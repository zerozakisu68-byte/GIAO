# Third-Party Notices / 第三方许可

GIAO 本身以 MIT 许可证发布（见 `LICENSE`）。它使用了以下第三方项目，各自的版权与许可证归原作者所有。
GIAO itself is released under the MIT License (see `LICENSE`). It uses the third-party projects below, which remain under their own licenses.

Game names, images, and data from Genshin Impact are the property of miHoYo / HoYoverse. GIAO is not affiliated with them.
原神相关的名称、图片与数据版权归米哈游 / HoYoverse 所有，GIAO 与其无关。

## Calculation engine / 计算内核

| Project | License | Notes |
|---|---|---|
| [Genshin Optimizer](https://github.com/frzyc/genshin-optimizer) | MIT, © 2020-present frzyc | Calculation engine, solver, GOOD format, game data, assets, localization. Full text: `vendor/genshin-optimizer/LICENSE` |

## Desktop app / 桌面端

| Project | License |
|---|---|
| [Electron](https://github.com/electron/electron) | MIT (Chromium components: see `LICENSES.chromium.html` shipped with Electron) |
| [React](https://github.com/facebook/react) | MIT |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) | MIT |
| [lucide-react](https://github.com/lucide-icons/lucide) | ISC |
| [Zustand](https://github.com/pmndrs/zustand) | MIT |
| [Inter](https://github.com/rsms/inter) (via @fontsource-variable/inter) | SIL Open Font License 1.1 |
| [Noto Sans SC](https://github.com/notofonts/noto-cjk) (via @fontsource-variable/noto-sans-sc) | SIL Open Font License 1.1 |

Other npm dependencies keep their own licenses as declared in their packages.
其他 npm 依赖的许可证以各自包内声明为准。

## Scanner / 扫描器

| Project | License |
|---|---|
| [RapidOCR](https://github.com/RapidAI/RapidOCR) | Apache-2.0 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | MIT |
| [OpenCV (opencv-python-headless)](https://github.com/opencv/opencv-python) | Apache-2.0 |
| [NumPy](https://github.com/numpy/numpy) | BSD-3-Clause (with bundled components under their own licenses) |
| [Pillow](https://github.com/python-pillow/Pillow) | MIT-CMU |
| [python-mss](https://github.com/BoboTiG/python-mss) | MIT |
| [pywin32](https://github.com/mhammond/pywin32) | PSF |
| [RapidFuzz](https://github.com/rapidfuzz/RapidFuzz) | MIT |
| [Pydantic](https://github.com/pydantic/pydantic) | MIT |
| [PyInstaller](https://github.com/pyinstaller/pyinstaller) (bootloader) | GPL-2.0-or-later with bootloader exception |

## Packet-capture import / 抓包导入

Licenses for the capture program's components (anime-game-data, auto-artifactarium, Irminsul, PktMon, and others) are listed in `capture/licenses/`, and shipped in `resources/capture/licenses/` in the portable package.
抓包程序所用组件的许可证见 `capture/licenses/`，便携包内位于 `resources/capture/licenses/`。
