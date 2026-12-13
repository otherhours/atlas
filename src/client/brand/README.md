# Atlas logo

[atlas.svg](atlas.svg) is the source for the sign-in screen, workspace, browser icon, README and GitLab project avatar. The mark uses a 40 × 40 viewBox, a transparent background and three colors. Keep the original proportions and padding at every size.

| Shape | Color |
| --- | --- |
| Circle | Orange `#f97015` |
| Peak | White `#ffffff` |
| Foreground | Ink `#15171d` |

The app and favicon reference the same SVG. When the word “Atlas” appears alongside it, use an empty image alt attribute so screen readers announce the name once.

## GitLab avatar

From the repository root, use `rsvg-convert` from librsvg to export the transparent PNG.

```sh
rsvg-convert --width 192 --height 192 --output "$HOME/Downloads/atlas.png" src/client/brand/atlas.svg
```

Upload the PNG under **Settings → General → Project avatar**. GitLab stores the uploaded copy separately, so update it whenever the SVG changes.
