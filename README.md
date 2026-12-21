# Correlators of the 3d Ising CFT

An interactive site with the four-point functions of the spin field σ, the energy operator ε and the
stress tensor T of the critical 3d Ising model. It has two parts:

- **Correlator plots:** every nonvanishing correlator of σ, ε and T, in every ordering and every
  stress-tensor component, over the whole complex z plane.
- **Spectrum explorer:** the extremal spectra behind them.

The correlators are computed from a numerical-bootstrap solution of the mixed σ, ε, T system at
n<sub>max</sub> = 26 (Λ = 51). The site accompanies the paper

> C.-H. Chang, V. Dommes, R.S. Erramilli, P. Kravchuk, M.S. Mitchell, D. Poland and D. Simmons-Duffin,
> *Spectra and Correlators in the 3d Ising CFT*, [arXiv:2612.29505](https://arxiv.org/abs/2612.29505).

Please cite it if you use the site or its data. It continues C.-H. Chang, V. Dommes, R.S. Erramilli,
A. Homrich, P. Kravchuk, A. Liu et al., *Bootstrapping the 3d Ising stress tensor*,
[JHEP 03 (2025) 136](https://doi.org/10.1007/JHEP03(2025)136), [arXiv:2411.15300](https://arxiv.org/abs/2411.15300).

## Viewing the site

Open `index.html` through a web server, not from the file system, because the pages fetch their data
files. For example:

```
python3 -m http.server --directory . 8000
```

then go to http://localhost:8000/. Once the repository is public, GitHub Pages serves it from the
root of `main`.

The page "About the correlators" (`index.html`) defines the conventions, normalizations, how the
surfaces were computed and how accurate they are.
