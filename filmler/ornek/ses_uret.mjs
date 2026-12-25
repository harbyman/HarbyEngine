#!/usr/bin/env node
// ses_uret.mjs: filmin müziğini ve ayak sesini üretir (ses/muzik.wav, ses/adim.wav).  Notayı değiştirdiysen yeniden koş:  node filmler/ornek/ses_uret.mjs
//   Müzik oyuna göre yazıldı: boş karede susar, karakter başını uzatınca tek tek geri gelir.
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { wavYaz } from '../../tools/mirilti.mjs';
const SR = 44100, SES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ses'), PI2 = 2 * Math.PI, hz = m => 440 * 2 ** ((m - 69) / 12), NOTA = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, midi = s => NOTA[s[0]] + (s[1] === '#' ? 1 : 0) + 12 * (Number(s.at(-1)) + 1);
let tohum = 7; const zar = () => { tohum = (tohum * 48271) % 2147483647; return tohum / 2147483647 * 2 - 1; };

// tahta çubuklu çalgı: temel ses, dördüncü katı ve kısa bir tokmak tıkırtısı      teller: çekilen kalın tel (Karplus-Strong)
function cubuk(x, t, m, g) { const f = hz(m), n0 = Math.round(t * SR), sure = 1.5 * (440 / f) ** 0.45; for (let i = 0; i < sure * SR && n0 + i < x.length; i++) { const s = i / SR, a = Math.min(1, s / 0.0015); x[n0 + i] += g * a * (Math.exp(-s * 5.2 * (f / 440) ** 0.5) * Math.sin(PI2 * f * s) + 0.30 * Math.exp(-s * 15) * Math.sin(PI2 * f * 3.98 * s) + 0.10 * Math.exp(-s * 42) * Math.sin(PI2 * f * 9.2 * s) + 0.05 * Math.exp(-s * 160) * zar()); } }
function tel(x, t, m, g) { const f = hz(m), N = Math.round(SR / f), b = Float32Array.from({ length: N }, zar), n0 = Math.round(t * SR); for (let r = 0; r < 3; r++) for (let i = 0; i < N; i++) b[i] = (b[i] + b[(i + 1) % N]) / 2; let y = 0; for (let i = 0; i < 1.1 * SR && n0 + i < x.length; i++) { const k = i % N, v = b[k]; b[k] = 0.4965 * (v + b[(k + 1) % N]); y += (v - y) * 0.35; x[n0 + i] += g * 1.6 * y * Math.min(1, i / 60); } }

const x = new Float32Array(Math.round(12.5 * SR)), V = 0.30;      // V: bir sekizlik (100 vuruş/dakika)
const cal = (t0, dizi, g, f = cubuk) => dizi.split(' ').forEach((n, i) => { if (n !== '-') n.split('+').forEach(a => f(x, t0 + i * V, midi(a), g)); });
cal(0.00, 'G4 C5 E5 - D5 C5 E5 - G5 - E5 C5', 0.20); cal(0.00, 'C3 - G3 - A2 - E3 - F2 - G2 -', 0.30, tel);
cal(3.60, 'A4 C5 F5 - E5 D5 B4 - G4 A4 B4 D5 C5 - -', 0.20); cal(3.60, 'F2 - C3 - G2 - D3 - G2 - B2 - C3 - -', 0.30, tel);
// boş kare: sessizlik; baş uzanınca iki çekingen nota, yakalanınca tek ses, geri kayarken merdiven, sonda kapanış
cubuk(x, 8.42, midi('E4'), 0.17); cubuk(x, 8.80, midi('F4'), 0.17); cubuk(x, 9.28, midi('B5'), 0.15); cubuk(x, 9.28, midi('F5'), 0.10);
['G4', 'A4', 'B4', 'C5', 'D5'].forEach((n, i) => cubuk(x, 9.80 + i * 0.115, midi(n), 0.13 + 0.01 * i)); tel(x, 10.50, midi('C3'), 0.22); cubuk(x, 11.72, midi('E5'), 0.13); cubuk(x, 11.86, midi('G5'), 0.13); cubuk(x, 12.02, midi('C6'), 0.12); tel(x, 12.02, midi('C3'), 0.26);
{ const d = [[0.031, 0.18], [0.047, 0.14], [0.071, 0.10], [0.113, 0.07]], k = Float32Array.from(x); for (const [s, g] of d) { const n = Math.round(s * SR); for (let i = n; i < x.length; i++) x[i] += g * k[i - n]; } for (let i = 0; i < 0.25 * SR; i++) x[x.length - 1 - i] *= i / (0.25 * SR); }
wavYaz(path.join(SES, 'muzik.wav'), x);
// ayak sesi: tabanın yumuşak vuruşu ve kısa bir sürtünme
{ const a = new Float32Array(Math.round(0.20 * SR)); let l = 0, h = 0; for (let i = 0; i < a.length; i++) { const s = i / SR, z = zar(); l += (z - l) * 0.10; h += (z - h) * 0.45; a[i] = 0.55 * Math.sin(PI2 * (86 - 130 * s) * s) * Math.exp(-s * 38) + 1.1 * l * Math.exp(-s * 55) + 0.10 * (z - h) * Math.exp(-s * 70); a[i] *= Math.min(1, s / 0.002) * Math.min(1, (0.20 - s) / 0.03); } wavYaz(path.join(SES, 'adim.wav'), a); }
console.log('ses/muzik.wav, ses/adim.wav yazıldı');
