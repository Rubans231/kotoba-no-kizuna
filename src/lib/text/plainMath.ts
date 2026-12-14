const SYMBOLS: Record<string, string> = {
  rightarrow: '→', to: '→', leftarrow: '←', Rightarrow: '⇒', leftrightarrow: '↔', times: '×', cdot: '·', div: '÷', pm: '±',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', propto: '∝', infty: '∞', sum: 'Σ', prod: 'Π',
  int: '∫', partial: '∂', nabla: '∇', sqrt: '√', degree: '°', circ: '°', alpha: 'α', beta: 'β', gamma: 'γ', zeta: 'ζ', eta: 'η', nu: 'ν', xi: 'ξ', chi: 'χ', kappa: 'κ', Phi: 'Φ', Psi: 'Ψ', Theta: 'Θ', Lambda: 'Λ', Gamma: 'Γ', delta: 'δ', Delta: 'Δ',
  epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ', psi: 'ψ',
  sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln', exp: 'exp', lim: 'lim', max: 'max', min: 'min', omega: 'ω', Omega: 'Ω', hbar: 'ħ', ldots: '...', dots: '...', quad: ' ', left: '', right: '',
};

function plain(formula: string): string {
  return formula
    .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/g, '$1')
    .replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/\\([A-Za-z]+)/g, (command, name: string) => SYMBOLS[name] ?? command)
    .replace(/\\[,;! ]/g, ' ')
    .replace(/([_^])\{([^{}]*)\}/g, '$1($2)')
    .trim();
}

/** Models like to write formulas in LaTeX, which is hard to read as it is. Prices and other text with $ stay. */
export function plainMath(text: string): string {
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, formula: string) => plain(formula))
    .replace(/\$([^$\n]*[\\^_=][^$\n]*)\$/g, (_, formula: string) => plain(formula))
    .replace(/\\[([]([\s\S]+?)\\[)\]]/g, (_, formula: string) => plain(formula))
    .replace(/\\([A-Za-z]{2,})/g, (command, name: string) => SYMBOLS[name] || command)
    .replace(/\*\*([^*\n]+)\*\*/g, '$1');
}
