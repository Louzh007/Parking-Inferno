# 炼狱停车场 2.0 · 40 秒预告片

从项目根目录运行。成片为 24 fps，3840 × 1680 的宽银幕画面放入 3840 × 2160 的视频。七关调用游戏的场景和车型，暂停物理模拟，按分镜控制车辆和镜头。片中的「完美入库」由后期叠加。拍摄不改变正式游戏。

- `shots.ts` 编排机位、车辆和事件，时间单位为秒。前 4 秒在海岸，第 4 至 10 秒切换到 Blender 棚拍。第 30 秒开始倒车，36 秒出片名。
- `capture.cjs` 指定每一关对应的全片帧号。独立 Chrome 会话仅在本次拍摄中让摄影机可以控制车灯。
- `studio.py` 调用 Blender EEVEE 重建车漆和摄影棚灯光。
- `score.py` 合成原创音乐、环境音和雷达音，`finish.py` 负责调色、字幕和音视频合成。

## macOS 重新出片

本机使用 Node 22、Chrome、Blender 5.2，以及 ~/Library/Fonts 内的阿里巴巴普惠体 3.0 字重 85、105 和 115。安装好游戏依赖后，在一个终端启动 `npm run dev -- --host 127.0.0.1 --port 5291 --strictPort`，另一个终端执行以下命令。重新出片会覆盖同名视频。

```sh
export WORK="$(mktemp -d)"
python3 -m venv "$WORK/py"
export PATH="$WORK/py/bin:$PATH"
python -m pip install numpy scipy pillow imageio-ffmpeg opencv-python-headless
npm install --prefix "$WORK" playwright-core@1.66.0
NODE_PATH="$WORK/node_modules" node scripts/trailer/capture.cjs render
HERO_SCALE=200 HERO_DIR="$WORK/hero4" HERO_SAMPLES=8 /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/trailer/studio.py
python scripts/trailer/score.py "$WORK/mix.wav"
python scripts/trailer/finish.py
ffmpeg_bin=$(python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')
"$ffmpeg_bin" -y -i artifacts/trailer/Parking-Inferno-2.0-4K.mp4 -vf scale=1920:1080:flags=lanczos -c:v libx264 -crf 18 -preset fast -c:a copy -movflags +faststart artifacts/trailer/Parking-Inferno-2.0-1080p.mp4
```

仅试拍时，将 capture.cjs 后的 render 改成 proof。可追加关卡编号，只重拍选定关卡。背景车辆可能随场景随机种子变化。

公开发行前请核对项目 README 和 public/models/carrier/aircraft-credits.txt 中记录的蓝鲸及战机素材使用许可。
