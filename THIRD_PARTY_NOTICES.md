# Third-party notices

What this repository contains or installs that was made by others. Türkçesi: bu depoda ya da kurulumunda başkasına ait olan her şey.

## Installed by `npm install` (not included here)

| Package | Version | License |
|---|---|---|
| three (three.js) | 0.186.1 | MIT, (c) 2010-2026 three.js authors |
| @pixiv/three-vrm and its parts | 3.5.5 | MIT, (c) 2019-2026 pixiv Inc. |
| playwright, playwright-core | 1.64.1 | Apache-2.0, (c) Microsoft Corporation |

`npm run tarayici` downloads the Chromium headless shell that Playwright pins; it comes with its own licenses (mostly BSD-3-Clause).

## Programs you install yourself

| Program | License | Needed for |
|---|---|---|
| Node.js | MIT | everything |
| FFmpeg | LGPL or GPL, depending on the build | video and sound; called as a separate program |
| Python, numpy (BSD-3-Clause), faster-whisper (MIT) | | only the `soz` command |
| fontTools (MIT) | | only `ortak/harf/harf_cikar.py` |

## Included in this repository

### Archivo Black: `fonts/ArchivoBlack.ttf`

Copyright 2017 The Archivo Black Project Authors (https://github.com/Omnibus-Type/ArchivoBlack). SIL Open Font License 1.1, full text in `fonts/ArchivoBlack-OFL.txt`.

### Anton: `ortak/harf/anton.json`

Outlines of the capital letters, digits and punctuation of Anton, converted to JSON. Copyright 2020 The Anton Project Authors (https://github.com/googlefonts/AntonFont.git). SIL Open Font License 1.1, full text in `ortak/harf/Anton-OFL.txt`.

### Sample character: `models/ORNEK.vrm`

Made for this repository by `tools/karakter_uret.mjs`, which builds the whole model from numbers: no downloaded mesh, texture or artwork. Made by harbyman. The script is under the license of this repository; the model file is under the VRM Public License 1.0 (https://vrm.dev/licenses/1.0/). The permissions stored in the file: everyone may use the avatar, commercial use by corporations is allowed, redistribution and modification are allowed, credit is not required; excessively violent, sexual, political or religious, and antisocial or hateful uses are not allowed.

### Sample character: `models/ORNEK2.vrm`

`VRM1_Constraint_Twist_Sample` by pixiv Inc., (c) 2022 pixiv Inc., from the official VRM specification repository:
https://github.com/vrm-c/vrm-specification/tree/master/samples/VRM1_Constraint_Twist_Sample

Licensed under the VRM Public License 1.0 (https://vrm.dev/licenses/1.0/). The permissions stored in the file: everyone may use the avatar, commercial use by corporations is allowed, redistribution and modification are allowed, credit is not required. The file is included unmodified; only its name was changed. The license of this repository does not apply to it.

### Code adapted from other projects

- **three.js** (MIT, (c) 2010-2026 three.js authors): the ACES tone curve in `4-cizim/son.js` (Stephen Hill's fit, first published in BakingLab, MIT, (c) 2016 MJP) and, in `4-cizim/govde.glsl.js`, the derivative-based tangent frame and the bump mapping (after Morten Mikkelsen, "Bump Mapping Unparametrized Surfaces on the GPU"). `4-cizim/golge.js` changes three.js's own shadow code while it runs.
- **three-vrm** (MIT, (c) 2019-2026 pixiv Inc.): the spring bone calculation in `2-fizik/` gives the same result as the library's and follows its order of steps; the outline and the two-tone shading ramp in `4-cizim/govde.glsl.js` follow its MToon material.
- **Hash without Sine** (MIT, (c) 2014 David Hoskins, https://www.shadertoy.com/view/4djSRW): the noise function in `4-cizim/bulanik.js`.
- **Value noise hash** (MIT, (c) Inigo Quilez, https://www.shadertoy.com/view/4sfGzS): the 3D hash in `4-cizim/hava.js` and `ortak/oda/atolye.js`.
- **Distance functions** (MIT, (c) Inigo Quilez, https://iquilezles.org/articles/distfunctions/): the ellipsoid, capsule and smooth minimum in `tools/karakter_uret.mjs`.

The MIT license text of these projects:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### Published techniques used, written from scratch

- Cloth solver in `2-fizik/`: Miles Macklin and others, "XPBD: Position-Based Simulation of Compliant Constrained Dynamics", 2016.
- Oil paint filter in `4-cizim/yagli.js`: the Kuwahara filter, after Giuseppe Papari and others, "Artistic Edge and Corner Enhancing Smoothing", 2007.
- Bounce light in `ortak/oda/sekme.js`: Alexander Keller, "Instant Radiosity", 1997.
- Interleaved gradient noise and the 13-sample bloom downsampling: Jorge Jimenez, "Next Generation Post Processing in Call of Duty: Advanced Warfare", SIGGRAPH 2014.
- Curvature on triangle meshes: Szymon Rusinkiewicz, "Estimating Curvatures and Their Derivatives on Triangle Meshes", 2004.
- Second-order spring with frequency, damping and response: t3ssel8r, "Giving Personality to Procedural Animations using Math".

The textures in `4-cizim/doku/` and the sounds and music in `filmler/ornek/ses/`, `filmler/tarifler/ses/` and `sablon/ses/` were generated by us from code. The voices come from `tools/mirilti.mjs`; the other generator scripts are not part of this repository.
