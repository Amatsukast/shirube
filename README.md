# Shirube (導)

English | [日本語](README.ja.md)

A VS Code extension for drawing lines, arrows, circles and boxes on an image to tell an AI "change this, like so". Positions and directions are hard to put into words, so draw them instead.

When you save, you get the marked-up image, the original image, and a Markdown file listing the position and note of each mark. Any AI that can read files, such as Claude Code, can use them.

The name 導 (*shirube*) is Japanese for "guide" or "signpost".

![Marks drawn on an image, with a note for each number](docs/screenshot.png)

## Usage

1. Open an image. The drawing page opens in your default browser (set `shirube.openIn` to `vscode` to use a VS Code tab instead).
   - Right-click an image in the Explorer and choose **Draw with Shirube（導で描く）**.
   - Or start with an empty page: click **Shirube** in the status bar, or run **Shirube（導）: Open Empty Page** from the Command Palette. Then paste a screenshot (`Ctrl+V`) or drag an image in (in a VS Code tab, hold `Shift` while dropping).
   - Or click a **Draw with Shirube** link that your AI posted in the chat (see [Setting up your AI](#setting-up-your-ai)).
2. Drag with the left button to draw. Each mark gets a number. Write what you want for each number in the panel on the right.
3. Press `Ctrl+S` to save, then tell your AI that you have drawn on the image.

| Action | Key / mouse |
|---|---|
| Pen, arrow, circle, box, eraser | `1` to `5`. The right-button menu also picks shapes and colors |
| Toggle the eraser | Tap `Shift` (or hold it to erase temporarily) |
| Constrain the shape | Hold `Shift` while drawing (pen: straight line, arrow: 45° steps, circle: perfect circle, box: square) |
| Line width | `Ctrl` + wheel |
| Zoom / pan / fit | Wheel / middle-button drag or `Space` + left drag / `F` |
| Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` |

Supported images: png, jpg, webp, gif, bmp and avif. Your drawing is lost when you close the tab, so save first. If there are unsaved marks, you are asked before the image is replaced and before the browser tab closes (but not when you close a VS Code tab). Keep VS Code open until you save, even when drawing in the browser. If it is closed, the files are downloaded instead.

## Language

The drawing page and the saved files are in English or Japanese. By default they follow your browser (or your OS, in a VS Code tab): Japanese if it is set to Japanese, English otherwise. To switch, use the button at the bottom left of the page or the `shirube.language` setting. Your choice is remembered, and marks and notes stay as they are when you switch. Menus and setting descriptions follow the display language of VS Code.

## Saved files

Files are saved to `.shirube/` in the first folder of your workspace. A `.shirube/.gitignore` is added so that they stay out of your project's Git repository. To save somewhere else, use the folder button at the top of the page or the `shirube.saveFolder` setting. The button opens a folder picker in VS Code. If no folder is open in VS Code, files are saved to `.shirube/` in your home folder.

| File | Contents |
|---|---|
| `<timestamp>_<name>.md` | The overall note, and the number, shape, color, position (in pixels of the original image) and note of each mark |
| `<timestamp>_<name>_marked.png` | The image with the marks. Transparent areas are filled with gray |
| `<timestamp>_<name>_orig.png` | The original image. Transparent areas stay transparent |
| `<timestamp>_<name>_m<number>.png` | Only when marks overlap: one image for each overlapping mark |

Names start with a timestamp, so sorting by name puts the newest at the bottom. If you add marks to the same image and save again, the first copy of the original image is reused (the Markdown file says which one). Old files are not deleted automatically, so delete them when you no longer need them.

## Setting up your AI

[skills/shirube/SKILL.md](skills/shirube/SKILL.md) explains how to read the saved files and how to create a "Draw with Shirube" link. Without it, your AI will not know what to read when you say that you drew something.

- **Claude Code:** Copy the whole `shirube` folder to `~/.claude/skills/` (so that you have `~/.claude/skills/shirube/SKILL.md`). Claude Code finds it automatically. You do not need to add anything to its memory or to CLAUDE.md.
- **Other AIs:** Paste the contents of `SKILL.md` into the instructions file of your AI.

You can copy the folder from `skills/shirube` in this repository, or from the installed extension (`~/.vscode/extensions/amatsukast.shirube-<version>/skills/shirube`). When you update the extension, copy the skill again. It is not updated automatically.

To help the AI find your drawing, the location of the last saved document is always written to `~/.shirube/latest.txt`. You can change the save folder without changing anything on the AI side.

How the link works: the AI creates a file with the extension `.shirube` containing the path of an image on a single line, and posts a link to it in the chat. Clicking the link opens Shirube with that image loaded.

## How it works

A page in the browser cannot write files to a fixed location. So the extension runs a small server that accepts connections only from this PC (127.0.0.1). It serves the page, receives your drawing and saves it. Nothing is sent to any outside server.

## Installation

Download the `.vsix` from [Releases](https://github.com/Amatsukast/shirube/releases), then choose "…" → "Install from VSIX..." in the Extensions view of VS Code. Or run `code --install-extension shirube-0.4.0.vsix`.

To build the `.vsix`: create a `dist` folder, then run `npx @vscode/vsce package --out dist/`

## License

[MIT License](LICENSE). **Commercial use is OK.** Free to use at work or personally. You may modify and redistribute it (include the copyright notice and license text from `LICENSE` when you do). No warranty.
