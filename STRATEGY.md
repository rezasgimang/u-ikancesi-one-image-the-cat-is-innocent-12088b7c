# Strategy — The Saintly Alibi

## The moment
The brief wants the innocent pose and the incriminating clue to collide
so a viewer laughs and solves the crime in the same second, even at
thumbnail size. So the picture is one frozen moment with a single
carrying clue: a ginger tabby sitting bolt upright like a little saint
— paws together, eyes half-closed in perfect serenity, halo glowing
behind its head — while a trail of muddy pawprints leads from a tipped
terracotta pot, soil spilled everywhere, straight to the cat. A leaf
stuck to its whisker, a soil smudge on its cheek, a muddy print on its
own paw, and one soil clod still mid-bounce are the details that close
the case. The cat denies everything.

## Composition
- The cat's head fills the upper frame; half-closed eyes with a halo
  ring are the first thing read at small size.
- One bold visual path: orange pot (left) → dark soil → muddy
  pawprint trail → the cat's paws (right). The trail is the joke's
  spine and is drawn large and dark so it reads at thumbnail size.
- Warm golden light, dark brown background with soft bokeh, wooden
  floor — moody, not flat daylight.

## Craft (drawn entirely with code)
- No image assets, no network: `main.ts` rasterises shapes itself —
  scanline-filled polygons and bezier blobs, thick stroked paths,
  vertical gradients — at 2x supersampling, then downsamples for soft
  anti-aliased edges.
- The PNG is encoded by hand (IHDR/IDAT/IEND with CRC32 and zlib
  deflate): 1024x1024, well under the 1 MiB gate, written to
  `/output/entry.png` (or `$MAKEFUN_OUTPUT_DIR`).
- Iterated twice after viewing renders: v1 hid the pawprint trail
  behind the body and left the eyes wide open; v2 fixed the serene
  half-closed lids and the halo but the trail merged into one dark
  blob under the paws; v3 spaces three distinct prints from the pot
  to the paws.
