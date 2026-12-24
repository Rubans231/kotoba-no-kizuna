//! What this computer has to run models with. Memory is in MiB throughout,
//! as nvidia-smi and llama-server report it.

use serde::Serialize;
use std::path::Path;
use std::process::Command;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Gpu {
    pub name: String,
    pub memory_mb: u64,
    /// Shares the computer's memory, as on Apple Silicon.
    pub unified: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Hardware {
    pub gpus: Vec<Gpu>,
    pub memory_mb: u64,
    pub threads: usize,
    /// Where the models go.
    pub disk_free_mb: Option<u64>,
}

impl Hardware {
    /// Memory a model can be loaded into: the largest graphics card, or most of the shared memory.
    pub fn model_memory_mb(&self) -> u64 {
        let card = |gpu: &Gpu| if gpu.unified { gpu.memory_mb.min(self.memory_mb * 2 / 3) } else { gpu.memory_mb };
        self.gpus.iter().map(card).max().unwrap_or(0)
    }
}

/// `llama_server`: the one the app would start, which knows best which devices it can use.
pub fn scan(llama_server: &Path, data_dir: &Path) -> Hardware {
    let system = sysinfo::System::new_with_specifics(sysinfo::RefreshKind::nothing().with_memory(sysinfo::MemoryRefreshKind::everything()));
    let memory_mb = system.total_memory() / 1_048_576;
    let mut gpus = llama_devices(llama_server);
    if gpus.is_empty() {
        gpus = nvidia_gpus();
    }
    Hardware {
        gpus,
        memory_mb,
        threads: std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1),
        disk_free_mb: disk_free_mb(data_dir),
    }
}

fn output(command: &mut Command) -> Option<String> {
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(command, 0x0800_0000);
    let output = command.output().ok()?;
    // llama-server prints the list to stderr in some versions.
    Some(format!("{}{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr)))
}

fn llama_devices(llama_server: &Path) -> Vec<Gpu> {
    output(Command::new(llama_server).arg("--list-devices")).map(|text| parse_llama_devices(&text)).unwrap_or_default()
}

/// Lines like `  Vulkan0: NVIDIA GeForce RTX 4070 Ti (12282 MiB, 11000 MiB free)`.
fn parse_llama_devices(text: &str) -> Vec<Gpu> {
    text.lines()
        .filter_map(|line| {
            let (id, rest) = line.trim().split_once(": ")?;
            let (name, memory) = rest.rsplit_once(" (")?;
            let total: u64 = memory.split_whitespace().next()?.parse().ok()?;
            let unified = id.starts_with("Metal") || id.starts_with("MTL");
            Some(Gpu { name: name.trim().to_string(), memory_mb: total, unified })
        })
        .collect()
}

fn nvidia_gpus() -> Vec<Gpu> {
    let Some(text) = output(Command::new("nvidia-smi").args(["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"])) else {
        return vec![];
    };
    text.lines()
        .filter_map(|line| {
            let (name, memory) = line.rsplit_once(',')?;
            Some(Gpu { name: name.trim().to_string(), memory_mb: memory.trim().parse().ok()?, unified: false })
        })
        .collect()
}

/// Free space on the disk that holds `dir`, or the nearest folder above it that exists.
fn disk_free_mb(dir: &Path) -> Option<u64> {
    let dir = dir.ancestors().find(|d| d.exists())?.canonicalize().ok()?;
    let disks = sysinfo::Disks::new_with_refreshed_list();
    disks
        .list()
        .iter()
        .filter(|disk| dir.starts_with(disk.mount_point()))
        .max_by_key(|disk| disk.mount_point().as_os_str().len())
        .map(|disk| disk.available_space() / 1_048_576)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_devices_llama_server_lists() {
        let text = "ggml_vulkan: Found 1 Vulkan devices:\nAvailable devices:\n  Vulkan0: NVIDIA GeForce RTX 4070 Ti (12282 MiB, 11000 MiB free)\n  Metal: Apple M2 Pro (21845 MiB, 21845 MiB free)\n";
        let gpus = parse_llama_devices(text);
        assert_eq!(gpus.len(), 2, "{gpus:?}");
        assert_eq!(gpus[0], Gpu { name: "NVIDIA GeForce RTX 4070 Ti".into(), memory_mb: 12_282, unified: false });
        assert!(gpus[1].unified);
    }

    #[test]
    fn counts_shared_memory_only_in_part() {
        let mac = Hardware { gpus: vec![Gpu { name: "M2".into(), memory_mb: 21_845, unified: true }], memory_mb: 16_384, threads: 8, disk_free_mb: None };
        assert_eq!(mac.model_memory_mb(), 10_922);
        let none = Hardware { gpus: vec![], ..mac };
        assert_eq!(none.model_memory_mb(), 0);
    }

    #[test]
    #[ignore = "looks at this computer"]
    fn live_scan() {
        println!("{:#?}", scan(Path::new("llama-server"), &std::env::temp_dir()));
    }
}
