# Character art

What the app generates with ComfyUI for companions from the
[Random banner](banners.md#random-banner), and when. The built-in companions come with their
art. To set it up, see
[ComfyUI setup](../src-tauri/comfyui/README.md).

## Images

| Image | Size | Shown |
|---|---|---|
| Chat scene | 1344×768 | Behind the chat |
| Sprite | 896×1152, transparent | Over the chat scene |
| Splash art | 832×1216 | Gacha reveal |

The chat scene is generated right after a pull. Sprites and splash art follow once you
approve the companion in the [Studio](#studio). Progress appears in the **Log** panel.

Sprites and splash art use the best source available, and are redrawn when a better one
appears:

1. `lora`: the companion's trained LoRA, if [LoRA training](#lora-training-experimental) is
   turned on
2. `ipadapter`: up to four reference images at once: portrait, front view, face and upper
   body. This is the default
3. `prompt`: the text description only

If a LoRA file is missing from disk, the app uses the next source until it is trained again.

## Sprite cutout

SAM 2.1 separates the character from any background. It runs on the CPU and takes
5-10 seconds per image. Install the model with `./scripts/download-sam2.sh`.
Without it, sprites are skipped and other art still works.

Held objects can be lost on busy backgrounds, so the sprite prompt asks for a
plain one. If no character is found, the image is generated again, up to 3 times.

| File | Role |
|---|---|
| `src-tauri/src/ai/sam2.rs` | Finds the character |
| `src-tauri/src/ai/cutout.rs` | Refines the edge, recovers held objects, trims |

## Studio

Where you decide how a companion looks. A dot on the tab means someone is waiting for you.

| Stage | What happens |
|---|---|
| `design` | Her first picture is drawn |
| `design_review` | **You** approve it, change it, or start over |
| `training_set` | **LoRA off (default):** one picture for each emotion (happy, sad, surprised, thinking, embarrassed, annoyed), each in a pose of its own. **LoRA on:** front and back views and 24 images, 40% close-up, 40% upper body, 20% full body |
| `set_review` | **You** approve the images, change or discard some, or start over. Click a picture for a bigger look |
| `ready` | They are used as references for all her art |

To change a picture, paint over a part, type what should change, or both:

| Painted | Typed | Result |
|---|---|---|
| Yes | Yes | The painted part is redrawn with the change |
| Yes | No | The painted part is redrawn |
| No | Yes | The whole picture is redrawn with the change, using the current one as a reference |

A change typed for the design also goes into her description, so later images have it. The
model server rewrites the description; without it, the text is put in front.

To start over, **Random new look** has the model server invent different hair, clothes and
colours, and **Same look, new picture** draws the same description again.

**Chat sprites.** Training images are only made with LoRA training on. Without it, only what the
chat needs is drawn and reviewed: the sprite she stands in chats with, from her design, and one
for each emotion. The sprite can be drawn again, as it is or with a change in your words, in the
review; **Change her chat sprites** opens it again any time later. Approved, it stays (only a new design, or a LoRA, has it redrawn).
The language model server writes a pose and a prop action for each emotion from her look
(Aoi's book slips from her hand when she is embarrassed; she pouts and looks away when she
is angry), once per character; without it, generic poses are used (`src/lib/emotionSet.ts`).
Each picture also has its own camera angle, chosen to fit the feeling: three-quarter when
happy, in profile when sad, from below when surprised, from behind looking back over her
shoulder when embarrassed, looking away in profile when annoyed (`ANGLES` in
`src/lib/emotionSet.ts`; the model's own angle is kept if it names one). Her design faces the
viewer, so the reference is weaker the further the camera turns (0.55 front, 0.45
three-quarter, 0.38 side, 0.32 back); with LoRA on, the training poses get the same
treatment. A picture from behind has no face to find, so it has no lip-sync frames. The approved pictures become her chat frames for those emotions; only
the mouth is drawn over them for lip-sync. Neutral stays her design.

**Automatic.** *Settings > Character art > Create characters automatically* (off by default)
approves designs and sets without asking. The design review has a checkbox that turns it on,
after a popup that says where to turn it off again.

While the Studio is drawing and you are on another tab, a card on top of the notification centre
(the bell) shows the progress; its button goes to the Studio.

In `set_review`, select images to discard them together, then draw replacements or approve
what is left (at least 4 training images). A finished companion can be reopened at any time. With
a LoRA, her sprite and splash art are redrawn when you approve her again.

Work continues after a restart. After an error, press **Try again** or restart the app.

| File | Role |
|---|---|
| `src/lib/studioQueue.ts` | Draws what doesn't need you |
| `src/lib/studioActions.ts` | What the buttons do |
| `src/lib/trainingSet.ts` | Poses and composition |

## Archive

The **Archive** tab keeps everything made for a companion: her profile and every image with
its prompt, including replaced, rejected and discarded ones. Companions you discarded or
wagered stay there too. Nothing is deleted from disk; a companion takes about 40 MB, plus
about 1 MB for each change.

## Faces and lip-sync

Each companion, and the headmaster, gets frames of her sprite: her normal face with the
mouth open, and six expressions (happy, sad, surprised, thinking, embarrassed, annoyed),
each with the mouth closed and open. With each reply the companion picks the face she
makes; while she writes one, she is thinking. While her voice plays, her mouth opens
whenever the voice is louder than a whisper; a reply that isn't spoken moves her lips for a
moment as it lands.

Only her face is redrawn, with the inpaint workflow, and only the lower middle of it for an
open mouth. The face is found with ComfyUI's face detector (`workflows/face_mask.json`).
Her sprite's transparency is put back on each frame, so all frames have the same outline
and switch without a jump. A new sprite gets new frames. Without ComfyUI, or if no face is
found, she keeps her one picture.

A sprite under about 0.75 megapixels (the headmaster's, Aoi's and Sora's shipped ones) is
redrawn about 1.4 times bigger and made small again, and only the pixels around the redrawn
part are taken from it, so a mouth is not drawn in a few dozen pixels. The headmaster's
frames name his glasses, moustache and goatee, turn away lipstick and a clean-shaven face,
and redraw his mouth less (0.45 and 0.55 instead of 0.6 and 0.7): "1boy, old man" alone gave
him lips without his beard, pasted on (`HEADMASTER_SPRITE` in
`src/lib/generation/expressionFrames.ts`).

A frame that came out wrong can be drawn again: **Redraw faces** on a companion's sheet
(Collection) and on the headmaster's page shows the drawn frames, zoomed on the face. Redraw
forgets that frame (a face takes the mouths drawn over it along) and its file; Redraw all
forgets all of them and finds the face again. The background generation draws them next.
Her sprite, and Studio pictures taken as her faces, are never deleted.

## Background generation

Shop pictures, faces and lip-sync frames, and [companions made ahead](banners.md#random-banner)
are made in the background, one at a time, and a card on top of the notification centre (the
bell, with a ring round it meanwhile) shows what and how far it is. Its button pauses it after the item being made; the pause lasts across restarts. Nothing about
a run is remembered: each time it asks what is missing, so it continues with what wasn't
made, also after a crash. What fails is tried again on the next start, or when you press
continue. The code is in `src/lib/generation/`.

## LoRA training (experimental)

Worth it mainly for full scenes. In a comparison on Aoi, four reference images matched her
training images as well as a LoRA did (similarity 0.94 and 0.93; 0.91 from the description
alone), but the LoRA drew better backgrounds. A LoRA needs the description too: with only the
trigger word, hair and eye colours are lost.

Off by default. Turn it on in **Settings → Character art**. It trains one companion at a
time from her approved images. Changing the images afterwards discards the LoRA.

**Pause** in the top bar or in Settings saves the progress and frees the GPU. It stays paused
until you press **Resume**, also after a restart.

Training starts when the GPU has enough free memory, and a companion whose LoRA file is
missing is trained again. The full output of the last run is in `training.log` in her
dataset folder.

Training can be interrupted at any time. Closing the app, a crash or Ctrl+C makes the
trainer save after its current step and stop; the next run continues from there. Power
loss costs at most 50 steps. The saved state is in `checkpoints/` in the dataset folder.
It is deleted when training finishes, or when the training images change.

Image generation waits while training runs, so pause it to generate images. A companion
whose training fails is tried again when the app starts.

Training uses `anima-aesthetic-v1.1`, the same model as generation. To train
against Base, set `KOTOB_ANIMA_DIT` to the Base file and pass
`useQualityTags: true` in `src/lib/loraPipeline.ts`.

### Test a LoRA by hand

1. Copy the prompt that the **Log** panel prints after training.
2. In ComfyUI, enable only that LoRA, at strength 0.7-0.8.
3. Leave out style words such as "sketch" or "pale colors".

LoRAs trained before 5 September 2026 were affected by bugs since fixed. Delete those
files and restart the app to train them again.
