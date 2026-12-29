---
name: shirube
description: Receive the marks (lines, arrows, circles, boxes) and notes that the user drew on an image with the VS Code extension Shirube (導), work out what they point at, and act on them. Also create "Draw with Shirube" links that ask the user to show something by drawing on an image. Use when the user says they drew something ("I drew it", "I marked it", "look at my marks", 「描いた」「導で描いた」「印を見て」), or when you want the user to show where and how an image should change.
---

# Shirube (導)

The user draws marks on an image, writes a note for each numbered mark, and saves. You read the image and the document to learn what should change and where.

Reply in the language the user is using. The document is in English or Japanese, whichever the drawing page was in. The names below are given as English / Japanese.

## Receiving a drawing (when the user says they drew it)

1. Find the document. Read `~/.shirube/latest.txt` (`~` is the home folder; on Windows `%USERPROFILE%`). It contains the path of the last saved document, wherever the save folder is. If it is missing, or the file it points to is gone, look for the newest `.md` whose name starts with a timestamp, in this order: the folder in the VS Code setting `shirube.saveFolder` if it is set (check the workspace, then the user `settings.json`), `.shirube/` in the first folder of the workspace, and `~/.shirube/`. If you still cannot find it, ask the user for the location (the page shows it after saving).
2. Read the document. It has the overall note, and the number, shape, color, position and note of each mark. The timestamp in its name is when it was saved: if it is clearly older than the drawing the user is talking about, tell them instead of using it.
3. Open the images named in the document as "Image with marks / 印を描いた画像" (`_marked.png`) and "Original image / 元の画像" (`_orig.png`), and match the numbers with the document. Use the original image to see what is under a mark. When the user adds marks to the same image and saves again, the earlier original is reused, so its timestamp may differ from the document's. Transparent areas of the original are gray in the image with marks.
4. If there is a section "Overlapping marks / 重なっている印", open each `_m<number>.png` and look at the marks one at a time.
5. For each number, briefly say what you understood: what should change, and where. If a note is "(none) / （なし）", read the intent from the overall note and the shape of the mark. If it can be read in two ways, ask the user.

Positions are in pixels of the original image: the top-left is (0, 0), x grows to the right and y grows down. If the user drew on a screenshot, convert to positions in the real thing using the visible area and the zoom. The line "Original file / 元のファイル", when present, is the location of the image before drawing.

## Posting a link to draw on (when you want the user to show you on an image)

1. Write the absolute path of the image, on a single line in UTF-8, to `links/<image name>.shirube` in the save folder (the folder of the document in `~/.shirube/latest.txt`; if nothing has been saved yet, `.shirube/` in the first folder of the workspace). Any folder works as long as the user can click the link. If you are creating `.shirube/` for the first time, also put a `.gitignore` containing only `*` in it.
2. Post `[Draw with Shirube](<path to that file>)` in the chat (for a Japanese-speaking user: `[導で描く](...)`). Write the path the same way as other file links that the user can open.
3. Add a short explanation, for example: "Click the link to open the image, draw on it, press Ctrl+S to save, and tell me when you are done." (in Japanese: 「押すと画像が開くので、描いて Ctrl+S で保存したら『描いた』と言ってください」).
