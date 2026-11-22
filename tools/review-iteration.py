"""Review one captured scene per API request; credentials stay in vision.py."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--source", type=Path, required=True)
parser.add_argument("--vision-tool", type=Path, required=True)
parser.add_argument("--files", nargs="*")
args = parser.parse_args()
source = args.source.resolve()
out = source / "reviews"
out.mkdir(exist_ok=True)
images = [source / name for name in args.files] if args.files else sorted(source.glob("*.png"))
report_path = out / "report.json"
report = json.loads(report_path.read_text(encoding="utf-8")) if report_path.exists() else []
done = {entry["image"] for entry in report if entry.get("success")}
for image in images:
    if image.name in done:
        continue
    prompt = (
        "这是零构建Three.js瑶光星系本地实机截图，场景名：" + image.stem + "。"
        "目标：母站克制观星；沙盒低遮挡、精细生态与电影感宇宙奇观。"
        "本图可能是主动打开的面板或飞近后的天体特写；这些状态允许面板与主体放大，勿当默认首屏。"
        "只审这张图：具体指出最多2处确实可见且应修复的问题与建议，"
        "关注主体是否可辨、构图/遮挡、黑洞光学、纹理、玩具特效。"
        "不要仅凭中文OCR猜测名称或推断功能。没有明显问题说通过。150中文字内。"
    )
    result = subprocess.run(
        [sys.executable, "-I", "-X", "utf8", str(args.vision_tool), prompt, str(image)],
        capture_output=True, encoding="utf-8", errors="replace", timeout=330,
    )
    answer = result.stdout + result.stderr
    (out / (image.stem + ".txt")).write_text(answer, encoding="utf-8")
    entry = {"image": image.name, "success": result.returncode == 0, "answer": answer.strip()}
    report.append(entry)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(("REVIEW " if entry["success"] else "FAILED ") + image.name + ": " + answer.strip(), flush=True)
    if not entry["success"]:
        sys.exit(result.returncode or 1)
