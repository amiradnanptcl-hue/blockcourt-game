# Sources for the art pipeline

Everything `tools/art/` reads that was not made here. All of it is free to use; nothing is paid for. The files stay in `assets-src/`, which is out of the repo and never goes to the web server. What ships is built from them into `public/models/`.

Fetched on 22 Dec 2026. Sizes are in bytes.

## Tools (not shipped)

| Tool | From | Licence |
| --- | --- | --- |
| Blender 5.3.0 | `https://www.blender.org/download/` (installed on the machine) | GPL-3.0-or-later. A tool only: its licence does not reach the pictures and models made with it. |
| MPFB 2.0.18, the MakeHuman add-on for Blender | `https://extensions.blender.org/download/sha256:c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad/add-on-mpfb-v2.0.18.zip`, 45,956,992 bytes, sha256 `c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad` | GPL-3.0-or-later for the code. A tool only. The body it makes is CC0 (below). |

## The athlete's body

| File | From | Licence |
| --- | --- | --- |
| `makehuman_system_assets_cc0.zip`, 280,737,770 bytes, sha256 `b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107` | `https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip` | CC0. Body mesh, shape targets, skeleton, skin and the base clothes the kit is cut from. |
| `human-base-meshes-bundle-v1.4.1.zip`, 50,643,039 bytes, sha256 `811f43accbb31a88266d932f8f5563b2d13586fca0ba2693aad1f5fe582b3515`, fetched on 25 Dec 2026. Only `human_base_meshes_bundle.blend` is read, sha256 `3c121505651140ceb4d69fd1d8923f7788ffadd81672f5be14845a5f2c75c137`, and of it only `GEO-body_male_realistic` | `https://download.blender.org/demo/asset-bundles/human-base-meshes/`, by Blender Studio | CC0 (`https://www.cgchannel.com/2023/06/download-blender-studios-free-human-base-meshes`). Made from a scan (`https://wiki.blender.org/release_notes/4.0/asset_bundles/`). The shape of the athlete from the collar to the ankles. |

MPFB's sliders give the athlete a skeleton, a skin and clothes that fit, but only a hint of muscle, and a waist narrower than that of a man 27 cm shorter. So `anatomy.py` poses that body as the scanned man stands, pulls it on to him, and brings it back to the athlete's own skeleton. The points stay the same points: the skeleton, the paint and the kit go on fitting.

The vest and the shorts are cut and painted by `kit.py` and hung by `cloth.py`: they fall on the body, fold over the belt and come to rest before their panels and piping are drawn. The socks and shoes are modelled from curves by `shoes.py`, with no maker's marks or shapes. The numbers and the word on the vest are set in Big Shoulders (below) by `kit_letters.py`, which is plain Python, as is `pictures.py`, the last step for the pictures. `athlete.mjs` runs the lot, and puts the heads below on the body it has made.

The gloved hand that points at things in the Demo is the same body's right hand: `hand.py` poses it, makes the glove from its own skin and lights it, and `hand_picture.py` cuts it out for the page. Nothing else goes into it.

## The players' heads

Ten men who do not exist, made on 23 Dec 2026 with AI picture and 3D tools on our own Higgsfield plan. Nothing was paid beyond the plan. For each man:

1. One picture of 4,096 x 4,096 dots with four views of him, front, left, back and right, in flat light (Nano Banana 3). It was asked every time for somebody invented who looks like no athlete and nobody famous. Kept as it came in `assets-src/heads/sheets/`, and never changed: Higgsfield's terms forbid removing the marks that say a picture was made by a machine. Cut in four, in `views/`.
2. One rough 3D scan from those four (Rodin 2.5, about 20,000 triangles), in `scans/`.

The rest is done here by `heads/`, and `npm run art:heads` runs it:

| Script | What it does |
| --- | --- |
| `scan.py` | Lays each picture on the scan to the dot, puts the scan's proportions right by them, and sets the head on the athlete's neck at a man's size |
| `thin.py` | Makes one closed skin of it, and three meshes of the triangles a phone can carry, with more of them for the face than for the back of the head |
| `paint.py` | Lays the mesh out flat and paints it from the four pictures at once, takes the last of the lamps out of the colours, works out what is skin, hair and cloth, and how the surface lies |
| `express.py` | Cuts the mouth open along the line between the lips, puts teeth and the dark behind them, and works out where every point of the face goes for a shout, a smile, a let-down and a blink |
| `join.py` | Sews the ten to the body with no gap and no crease, on the same bones, and packs `athlete3.glb` and the twenty pictures |

They run on a Python of their own, in `assets-src/heads/venv` (`python -m venv`, then `pip install mediapipe==1.5.0 trimesh scipy pillow opencv-contrib-python`), and read two of Google's MediaPipe models, Apache 2.0, kept in `assets-src/heads/models/`. They are tools: neither is shipped.

How a face moves is measured, not made up: it comes from USC ICT-FaceKit (MIT licence, `https://github.com/USC-ICT/ICT-FaceKit`), fetched on 25 Dec 2026. Kept in `assets-src/heads/ict/`: `LICENSE`, `vertex_indices.json`, `generic_neutral_mesh.obj` and, from the same folder `FaceXModel/`, the 36 shapes `jawOpen`, `mouthFunnel`, `mouthShrugLower`, `mouthShrugUpper`, `mouthRollLower`, `mouthRollUpper`, and left and right of `browDown`, `browInnerUp`, `browOuterUp`, `cheekSquint`, `eyeBlink`, `eyeSquint`, `eyeWide`, `mouthDimple`, `mouthFrown`, `mouthLowerDown`, `mouthPress`, `mouthSmile`, `mouthStretch`, `mouthUpperUp` and `noseSneer`. `heads/ict.py` reads them once and leaves `shapes.npz` and `marks.npz` beside them for `express.py`. 91 MB, not shipped: what ships is how far our own men's skin goes.

| File | From | What for |
| --- | --- | --- |
| `face_landmarker.task`, 3,758,596 bytes, sha256 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff` | `https://storage.googleapis.com/mediapipe-models/face_landmarker/` | Where the eyes, nose, mouth and chin are |
| `selfie_multiclass_256x256.tflite`, 16,371,837 bytes, sha256 `c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0` | `https://storage.googleapis.com/mediapipe-models/image_segmenter/` | What is hair and what is skin |

## The ATOSHI logo

`assets-src/brand/atoshi-logo-supplied.jpg`, 2,000 x 2,000 pixels, supplied by ATOSHI on 23 Dec 2026. It belongs to ATOSHI and comes under none of the free licences here. `tools/art/brand.py` holds its shapes as curves and its colours as numbers, and draws it again at any size. `python tools/art/brand.py` checks the drawing against the supplied picture (off by 0.62 of 255 shades on average, and 10 of its 4 million pixels on the wrong side of an edge) and writes:

- `docs/brand/`: the masters: `atoshi-logo.svg`, and two large pictures of it that are not in here.
- `public/brand/`: the page's logo and icons.
- `src/brand.ts`: the same shapes and colours for the game's code, which draws the logo on the ball, the floor, the kits and the screens.

The supplied file has a pale line three pixels wide down its right and bottom edges. That is a flaw in the export and is not copied.

## Lettering

| File | From | Licence |
| --- | --- | --- |
| `BigShoulders-VF.ttf`, 320,800 bytes, sha256 `4b4b24aa6f799aa73cdcd5b6fa840cbcbbb38b81fa9fa82c25126a4530c1ba44` | `https://raw.githubusercontent.com/google/fonts/main/ofl/bigshoulders/` | SIL Open Font Licence 1.1, kept beside it as `OFL.txt` |
| `barlowcondensed/`, two weights | `https://raw.githubusercontent.com/google/fonts/main/ofl/barlowcondensed/` | SIL Open Font Licence 1.1, kept beside them as `OFL.txt` |

Both are in `assets-src/fonts/`. `tools/art/arena_paint.py` is plain Python and needs numpy, scipy, Pillow, fonttools and brotli. It runs without Blender: `python tools/art/arena_paint.py [--look] [--only wood,marks,led,font]`.

## Motion

Four sources, none paid for and none needing an account. `npm run art:motion` builds every clip in about twenty seconds: `finishes.mjs` writes down the simulation's own numbers for a lay-up and a dunk, `motion.py` fits the takes to the athlete, `moves.py` makes the finishes, `reactions.py` poses thirteen reactions by hand (a fist on the heart, a flex, hands on the knees and so on, from no source at all), `export.py` writes the game's file. `motion.py -- --strips` draws each clip as a row of pictures into `docs/art/`.

**SkillMimic and SkillMimic-V2.** Apache 2.0, the same licence text in both, "Copyright [2024] [Yinhuai Wang]". The licence and a note of what was changed go out with the game in `public/credits.txt`. Only the data is used: the code builds on something that is not free for commercial use. Bases: `https://raw.githubusercontent.com/wyhuai/SkillMimic/main/skillmimic/data/motions/BallPlay-M/` and `https://raw.githubusercontent.com/Ingrid789/SkillMimic-V2/main/skillmimic/data/motions/BallPlay/`. Part of a `.pt` file can run code when it is opened. `skillmimic.py` never opens that part: it takes the numbers straight out of the archive. The author says that he is the player who was captured.

| Take | From | Bytes | sha256 | Clips |
| --- | --- | --- | --- | --- |
| shot_style1/005_014pickle_shot_001.pt | SkillMimic | 140,907 | `85695fc6040a9fc46269f6ed6873d2a862e927e165bda6ef9bcff6871012fbab` | jump_shot, and the slam's crouch |
| shot/009_006pickle_dribble2shot.pt | SkillMimic-V2 | 271,768 | `96adbeac3a2295d5b92351021301ae470face8af6d69530d26a884a14cb2d15b` | pull_up. On disk as `V2_009_006pickle_dribble2shot.pt` |
| layup/031_015pickle_layup_001_001.pt | SkillMimic | 217,771 | `e780146360767d76556e47b84fa73f4a4eae1d07d657b9afe0a23fdd2a816e89` | layup, and the dunk's run-in and take-off |
| rebound/002_025pickle_rebound_1.pt | SkillMimic | 139,563 | `36395688dfcbe03c071837ddfcc68bd513c66617d226b66cec164988ed08527f` | rebound, and both dunks' landings |
| catch/003_008pickle_catch_015.pt | SkillMimic | 147,627 | `86961a2aaf57cc5926e0ad8c90dda26ac57e2f874e3ccf6e9daaaf7bd86ab506` | catch |
| pass/004_016pickle_pass_001.pt | SkillMimic | 69,483 | `257fb7cf20b8f397333f4cb967adb93e474a46717a127d554573f3f62828bbbe` | pass |
| run/013_018pickle_run2_3.pt | SkillMimic | 109,931 | `16c386ffe9956ac00a582c66c22281e7260f781136ade2331deb3179cdb562ea` | dribble_run |
| back/041_018pickle_pick2back_7.pt | SkillMimic | 332,331 | `56cb3583583ab14337d0ff9a9b42d8e1d3409d89b68e9aef22848f206a5658d5` | dribble_stand and cross |
| lleg_style1/044_006pickle_lleg_2.pt | SkillMimic | 228,523 | `02ef1dff03d3375968e05f3808d757a72a29177cc00120c1aa14be16afb945e8` | legs |
| turn/042_018pickle_rturnover_30.pt | SkillMimic | 184,043 | `23db2536e29ebd21feae933fc3b8ab8bb598a3091960aac232827824c20d7777` | spin, with its own turn taken out: the game does the turning |

**CMU Graphics Lab Motion Capture Database**, `mocap.cs.cmu.edu`. Free to use, commercial projects included. The clips may be part of a product, but not be sold on their own, not even converted. Credit line: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217." BVH copies from `https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/<subject>/<clip>.bvh`, where the subject is the clip's first number written with three digits (006, 102, 124).

| Take | Bytes | sha256 | Clip |
| --- | --- | --- | --- |
| 06_01 | 374,476 | `fa33f300eea425b5cab5deeafbfbcc7ee26112dec6b2b7c4f3f655d80063f596` | walk |
| 104_09 | 267,844 | `265fc645e97673de5511961befb73d968828c8c072d3357b8f227ed61ad09221` | jog |
| 102_10 | 78,639 | `61575e8de393d7d6fa6a1df9af6eff0c34ca57fbbd89b0ea6728a3acad0d315d` | run |
| 102_27 | 136,628 | `e290d70ef33f028502ef057bcc0c9f84357a8ce9d923bf0b8bb211ce59300134` | slide |
| 124_04 | 552,985 | `6ae21fff5539bb4a481171a281f970811e6cc370b17e29c03cbb00afe466bf8d` | stand |
| 102_20 | 471,438 | `0e5d11f2802851d75f15b1590d3d33bfaab2808e5ae16706f466b8e8b6ddff1e` | ready |
| 102_24 | 253,512 | `810fcba67fbf159bd98ac19335662345d1fd75e82f4ee4b1bc13381d2746bd7c` | guard |
| 124_03 | 728,570 | `c2a55cada64a392e6516964de15081881c9a864d2babc84dbf2b47d14aecd647` | free throw |

Take 104_09 flips each foot over for a few keys as it swings through, and the shin is wrong while it lasts. `mend_feet` in `body.py` carries the knee, ankle and toes across each flip from the good keys either side. `ease_ankles` holds every foot to what an ankle can do.

**Mesh2Motion.** CC0. Base: `https://raw.githubusercontent.com/Mesh2Motion/mesh2motion-app/main/static/assets/human/animations/`. The files are packed. `node tools/art/unpack.mjs assets-src/mesh2motion/*.glb` writes the `.plain.glb` copies that Blender can read.

| File | Bytes | sha256 | Clip |
| --- | --- | --- | --- |
| clapping.glb | 61,608 | `4d603cf8b90b109950c82f73f11f00232c438670770a57a4ebb901a153319c5a` | clap |
| cheer-one-arms.glb | 68,852 | `9907b43132c15b5728a96f99bfd01808c06393ade80fb3dd955ae8276cb56927` | fist |
| cheer-two-arms.glb | 65,580 | `ee355b7a9722b0fa3db3109a88a977c35592cfdd00f36f22294dad85f416606a` | arms_up |
| idle-listening.glb | 60,600 | `baf99e376c145322be3a4132603df41c9a125ec603df9f116beaca0011d20f81` | hips |
| victory.glb | 62,560 | `660f7b607d0b396a863c0036028c81a5ef369309710d2e87ac04f1dfec49715d` | victory |

**ACCAD, The Ohio State University.** CC BY 3.0, `https://accad.osu.edu/research/motion-lab/system-data`. From `https://accad.osu.edu/sites/accad.osu.edu/files/Male2_bvh.zip`: `Male2_C7_RunBackwards.bvh`, 49,335 bytes, sha256 `ad18c5b27272e9a344190f0042109f7c8e295cd4d9ac75237906a4a7fa0c35c4`, the backpedal.

On disk: `assets-src/skillmimic/`, `assets-src/mesh2motion/`, `assets-src/accad/`, and `assets-src/cmu/` with most takes in `takes/<clip>/`.

### CMU takes on disk that nothing uses

The first thirteen were in the game until 23 Dec 2026, when SkillMimic's takes, which have the ball in them, took their place. The rest were fetched, looked at and never used.

| Take | Bytes | sha256 | What it is |
| --- | --- | --- | --- |
| 06_02 | 548,807 | `eee115a4d646fe07caa23807d5d42d59d0a9d018f989c67bdc1a294cf0d04812` | Dribble forward |
| 06_06 | 308,862 | `dcceaf3cc365ff4b64ce5cc87b13af1f212384325ae4592a6ba707bf4d799024` | Dribble back |
| 06_08 | 263,551 | `ab4fc21dcac6ba4f313e116248d901a7f61cfe09892b865a0d365eeaeabc4f0d` | Dribble sideways |
| 06_12 | 929,316 | `f5741499f6353d99dda378d4b4bce1c19715652860e5e42d236e5e1d4f54114f` | Crossover |
| 06_13 | 3,731,996 | `84da9e6e6f3094984b65214a8c5aa5143402365779a09401fcb6d8aae93fa33d` | Low freestyle |
| 06_14 | 367,274 | `76d42138b69cbb1d00aa5ec2d8f219943b9290522d4d2c9170db138863bf38cd` | Crossover into a shot |
| 06_15 | 419,648 | `b0132f43db552d83bbe1eccc2aa2a19fba4f5b473c6e4630e1f2226173c1f31c` | Dribble into a shot |
| 102_11 | 137,861 | `7aebb0abe9f64efebc1afafa5a5c97f184e886bfaa5f9e8c42aaa4407615bb2d` | Spin |
| 102_15 | 141,251 | `6607c6c3577ae44bbe3dc5d651762a74dec4ddf4c9c92a43cb3352c7250212b2` | Spin |
| 102_21 | 402,864 | `e2d03f09172680803241c15ce59a78f0f2e786f2b0b9218fb3bc2d87155625d6` | Fake and drive |
| 102_26 | 347,147 | `4513edcaf32f200e55501a56f04967704b7a4f5d5493171b05f4b31c677b7f88` | Slide |
| 124_05 | 600,324 | `4e240edfadeae9f0b611f91dd318e0336d3143e921d28873c8b04066c2b75f9f` | Jump shot |
| 124_06 | 531,077 | `b9fa361ee09e541b3206813a585722363321da01619da3f84b26ff793590eaa7` | Lay-up |
| 104_01 | 294,180 | `8820a57680c074514431d068d0c649d1f012405fdca7eb3a9313a32ac9699b46` | A jog through the space. Both feet are flipped over for more than a second at a time, too long to mend. |
| 102_22 | 191,463 | `95b5e412ce55e1d729233ac2f1d0f265cfefee083c1d2dfd99bddef490bdf853` | A burst forward from a stand. No place for it in how the match mixes its clips. |
| 102_25 | 230,934 | `86d5a52ed2d6b520ddd38a76c962e39d66045f56d2d6bf352bc943485d23d9b8` | The mirror of 102_24. The game mirrors clips itself. |
| 124_11 | 750,624 | `c57965f719a74c8487cab610d54e98aac9cb95051cb2087462da79645acc36db` | Standing long jumps, leaning forward with the arms down. Not a jump for a block or a rebound. |
| 141_11 | 527,003 | `e085f21cf05671d527d0670de8f775e2986ee5bd2c9f9041bef695cfbd52f075` | A walking catch at the chest and an overarm one-handed throw. Not a basketball pass. |
| 13_10 | 1,807,887 | `0cae88c2ae622232040f4ea7a8251ea9b2c02f4c9e0d88610f6f5e05368a838d` | Twenty seconds of reaching up on tiptoe with both hands. It leaves the floor once, by 10 cm, with the arms already held up and no bend in the knees. Not a block or a rebound. |
| 118_01 | 537,584 | `ff858993d4d2a0e755cd758e9588db90ab4b8ea42f5ddcad1b7bbef6b357326f` | One standing jump, 33 cm off the floor, from a deep crouch with the arms swung back. The arms stay at chest height and the body lands a third of a metre ahead. No better under raised arms than the jump shot's legs, which the block jump uses now. |
| 76_09 | 1,206,113 | `d1bcce65dd2c2095a14be76dc3874bde2adff5c900fdec2432c77d78668663de` | Eight seconds standing, then four small steps backwards at 0.5 m/s. A defender backs up at 2 to 4 m/s, and steps this short would have to be played four to eight times too fast. |

## The people round the courts

24 pictures of 2,048 x 2,048 dots, made on 25 Dec 2026 with GPT Image 2.6 on our own Higgsfield plan, 2 credits each. Nothing was paid beyond the plan. Who is on them, and what was asked for word for word, is in `crowd_people.py`: 21 people in 22 poses each, two in suits, 24 walking along a street and 24 at the seaside. Each was asked for as somebody invented who looks like nobody famous, in front of flat green, with the clothes that the game dyes in flat magenta. They are kept as they came in `assets-src/crowd2/raw/`.

| Picture | Bytes | sha256 |
| --- | --- | --- |
| p01.png | 5,138,771 | `934a5993c77a2993a83b39933037f9781c53cc3fb0560b45a65797846ef1e8f7` |
| p02.png | 4,853,173 | `c28deea224ec169aeb23aa1be68ac6b822eba3b160ddb9c38f0ebc4cb4751485` |
| p03.png | 5,090,525 | `1f4502e0a5b879df49ff36a71013070d6468dc98bc2d628d20a3a5dd336b2aba` |
| p04.png | 5,082,470 | `2555e9b9dbeee046fd4d2c5eb10aea9ed21b61b3aef9c9ed8f4807ac626883b1` |
| p05.png | 5,419,814 | `199b3216bd5094db532c9c845a67f878e5cdf6b263822b896975325892a9e295` |
| p06.png | 4,787,706 | `27dbe40dd27067915ed7f45066ec7b6ef89a43c421437f053f875752f4db4c31` |
| p07.png | 5,119,327 | `4710a1ec8fe7d3b513b756b8cc749927fd2c4a87759e1dda86c8c39962cbfca1` |
| p08.png | 5,052,838 | `e80f23f07d9a100b024a0f9f11a40039874322c1b5cc07600f024f5402127fcc` |
| p09.png | 4,659,017 | `9b66b1cbbd9672cbff0018b2669fadb01d2bb4a44e8b7b1c6ab5e6509ecc5281` |
| p10.png | 4,468,758 | `c98b7ffa85eef8a231ab2c523bf1c6870ea006733005b7a1af48b6f63060934e` |
| p11.png | 5,144,904 | `851638407f1c85272281bdbbb53ddfcb987ed3f73b2b3f2b09da3cc700c2ce0c` |
| p12.png | 5,510,488 | `86e78208bd6a8f90dea0d834df166c89883a4c47f739c797a27c814a5ae243c4` |
| p13.png | 5,419,957 | `c4f76c087b22115b3f5aa9d5436fbda459a0c0bcae4cfd2d767f54d9635819a1` |
| p14.png | 5,289,040 | `f804a24faf79ceb3ade8416e5c39d181e7429554695e5c231ab9c66ddd49db61` |
| p15.png | 4,330,309 | `f09e7547a9f178c66bbd5a9d98c30a5f7987aced2ab676d28589d5335fe1e2b1` |
| p16.png | 4,654,514 | `9b0c5c71a2e7ef3fa9a2239dbdbbfcd6ae65c4773247e062184c16e3ed8e536f` |
| p17.png | 4,967,746 | `1fe7dd6f97b29cf9c0095e945280c218a7349119e83b1aa6aaa333a98c3553f9` |
| p18.png | 4,645,453 | `c69897c14bf86ac170359f36e40d3e11d15bf5e68d1a8bdb59c1c2cf535dcef3` |
| p19.png | 4,262,895 | `b2591e3d9acb4b39daff3d430b98e642c451df19b9e5cbb489563b32990d8f89` |
| p20.png | 5,333,697 | `f6aab8e45b4d036f96b44889561aa4e93df45d28ac3d5634f52503458fe0fb1d` |
| p21.png | 4,130,901 | `4932824f43baaefbf94c9ce6194a53773bb3574906312dc1d3a7f83759be3046` |
| suits.png | 4,328,011 | `97cca389af925bff5b1e4f6b50336f83d76bf53aef80bd09e7a6cbd3d1ef7780` |
| walk_street.png | 5,276,902 | `3b56f5fd90e4d4483caeaabf4b10b8ebfd6ffdd9e64f8fcc312b3ffa36356e3c` |
| walk_beach.png | 5,789,746 | `e5a473d5c3e02c8845e9f9ec91637caa28ae29a74ca7a9cb525cc3db3958a24e` |

## Street court textures

ambientCG, `https://ambientcg.com`. Every material there is CC0. Each is the 1K JPG set, from `https://ambientcg.com/get?file=<name>_1K-JPG.zip`, unpacked into `assets-src/ambientcg/<name>/`.

| Material | Used for | Bytes | sha256 |
| --- | --- | --- | --- |
| Asphalt015 | The lot under the court paint | 8,574,862 | `ca1c9bd5d6b228385f3dbfc060e14fe869dedb6c062ed4ab9bfe9e40102c0c62` |
| Asphalt027C | The streets | 9,203,228 | `a172934828a013f3c1d481bed11c068871484a15621e9878d1ca4bfd657b56ce` |
| Bricks054 | Brick buildings | 8,173,230 | `0477cfdf106190768b599ef92f408f585cf8be98c756f331916a29cd1fc29558` |
| Bricks060 | The painted wall | 7,852,794 | `e8dce6fd843fce863bd60aa118ae904d52cef020b4db7d343a2e389fc489ac6f` |
| Concrete031 | Kerbs, plinths, walls, pavements | 7,823,020 | `3068e551435d3cdae3942017799d8871b940c88ebfaf5c2b87376972ae448fd6` |
| PavingStones128 | Nothing: tried for the pavements and dropped, they are concrete flags drawn over Concrete031 | 8,382,429 | `0a507f47fa86318ded7c128c1b7548ac5d6a50ae233905c2015dc2f704ac0d35` |
| Planks023A | Bench and bleacher boards | 6,793,089 | `0d3e5649dcfd41239c9d34c3214c410faec32175d7d77e7de53fba450e33f669` |
| CorrugatedSteel005 | Shutters and sheet metal | 5,894,008 | `4198faced790c75c551750d323ef384ea1ab353463b2067f44f8e5f5ff2d1a09` |

The street was built afresh on 25 Dec 2026 (`street_sheet.py`, `street_parts.py`, `street_set.py`, `street_paint.py`, `street_light.py`). Of these it uses Asphalt015, Bricks054, Concrete031 and Planks023A. The others were the first street's.

Four pictures of 2,048 x 2,048 dots or more were made for it with GPT Image 2.6 on our own Higgsfield plan, 2 credits each. Each was asked for as invented and without any lettering. They are kept as they came in `assets-src/street2/raw/`.

| Picture | What is on it | Bytes | sha256 |
| --- | --- | --- | --- |
| fronts.png | Eight fronts of old walk-up houses, straight on | 8,524,211 | `f3d4494c93d42cc7add84692612c7d9534c4216423eda650628f699fd649a3bb` |
| shops.png | Eight shop fronts with their lights on | 8,648,294 | `b17e370b812e68d4d6f7710868c5b0b03553ea610ffd94a0cce365667d62fa2d` |
| mural.png | The painting on the brick wall | 8,560,962 | `09a620e1e1c879edde09b30397877ef4de81bafeeda7ab0b6fd77fbf698a824c` |
| cars.png | A cab, a family car and a van, each from the side, the front and the back | 4,026,463 | `7017ae8e6afe9403ca751669827d9561d764abad16a933faa4ef4fa9533cf74a` |

The sky is EveningSkyHDRI022B, listed under the beach below, turned so that its sun is where the level's is.

## Beach

ambientCG again, CC0, taken on 24 Dec 2026 and unpacked into `assets-src/ambientcg/<name>/`.

| Material | Used for | Address | Bytes | sha256 |
| --- | --- | --- | --- | --- |
| Ground080, the 2K JPG set | The sand, with its footprints: its colour, how it lies and how high | `https://ambientcg.com/get?file=Ground080_2K-JPG.zip` | 24,890,799 | `7b8593f653a782eaa31e3cd504594b3eb7f940a742b11d91681ae28c7914f67f` |
| EveningSkyHDRI022B, the 8K set, of which only the tone-mapped picture | The clouds of the evening sky | `https://ambientcg.com/get?file=EveningSkyHDRI022B_8K.zip` | 60,540,449 | `5ff6aacebcc5c66257ad773f23f2452e1a7f8c6882c2b507188281b2af6ad44b` |

`npm run art:beach` (`tools/art/beach_paint.py`) turns the sky so that its sun is behind the basket, takes the clouds from the photograph, and paints the colours of the evening, the glow and the far hills. It rakes the low sun across the sand's own relief, so that each footprint has its shadow.

The planks of the boardwalk, the seats and the huts are the street court's Planks023A (above), tinted. Everything else that stands there is drawn by `beach_sheet.py` and built by `beach_parts.py` and `beach_set.py`, from numbers. `npm run art:beach` runs them all, one after another, and then works out the light: about six minutes with a graphics chip that Blender can use, and far longer on a laptop that is running from its battery.

## Sound

Every recording is CC0: no rights reserved and no credit asked for. They were taken on 23 Dec 2026 and are in `assets-src/sound/`. Freesound's are its own previews (Ogg, about 192 kbit/s).

`npm run art:sound` (`tools/sound/build.py`) cuts them into takes, evens them out, closes the beds into loops and writes `public/audio/*.mp3` and `src/audio/takes.ts`.

| Recording | Used for | Bytes | sha256 |
| --- | --- | --- | --- |
| [DigPro120 811910](https://freesound.org/people/DigPro120/sounds/811910/) | The ball on a wooden floor | 103,398 | `ad3163844f20e89095cae2f3d73863a8e64b8aa2c64d6da555b12f25c5a529c2` |
| [DigPro120 859910](https://freesound.org/people/DigPro120/sounds/859910/) | The ball on a wooden floor | 90,595 | `6fb5926851a9d18c5a73efcb9bfb243135150e35281cb14082763a74df31146c` |
| [cribbler 396309](https://freesound.org/people/cribbler/sounds/396309/) | The ball on stone, for the street | 125,976 | `6e5e62a6f4bd01590fdc1e9fa75358271507a006a5606b21096dbb25c25acbab` |
| [fattirewhitey 381410](https://freesound.org/people/fattirewhitey/sounds/381410/) | The net | 224,170 | `384831b17bd3a9dbecf05222d01a9fd5c545dfff81f5af6e72c37f6f561dadb3` |
| [21100495 655323](https://freesound.org/people/21100495/sounds/655323/) | The net | 201,922 | `f1fe1fa1fa4a79c4c2d89f8e29c9725352867b4e65273232de5773edb34ff1a6` |
| [reedhos 244348](https://freesound.org/people/reedhos/sounds/244348/) | The ring, and part of a dunk | 92,957 | `06d8665fc02b57750c4c9527354f5f313ba1b3b3af39408eeb885a8fc6353060` |
| [PerMagnusLindborg 324247](https://freesound.org/people/PerMagnusLindborg/sounds/324247/) | The backboard, and part of a dunk | 19,486 | `5f355310963b7571a40835e5f5ff1f6db236973a76b85aedd96073889c1494ea` |
| [derjuli 693390](https://freesound.org/people/derjuli/sounds/693390/) | Shoes squeaking | 176,896 | `b2647cc8fcc3efb83558dd7aea20ab88a33579d20239ef4f25b62d9c81ae0c28` |
| [adegenerate 71224](https://freesound.org/people/adegenerate/sounds/71224/) | Shoes squeaking | 160,443 | `e46a61990e570f3065cd442b1c772b3fa464ebe8f615619d644d96e84b85a18d` |
| [ralph.whitehead 565708](https://freesound.org/people/ralph.whitehead/sounds/565708/) | Steps and landings | 551,629 | `57cabb7cbd42201f809ad7c76b89acbace49a5c997ceb6fb349094907b4afcf8` |
| [toddcircle 451641](https://freesound.org/people/toddcircle/sounds/451641/) | Catches, slaps at the ball | 370,535 | `6613a9077d3a9ed36b091b56561f6bb09695b737c4d7df40d45aaa01ff908dee` |
| [SpliceSound 218318](https://freesound.org/people/SpliceSound/sounds/218318/) | The whistle | 37,205 | `1d49bfb0e78692f5a48a053cae420b99e3617d474a62b58763c50df8aff259f7` |
| [mcpable 131930](https://freesound.org/people/mcpable/sounds/131930/) | The horn | 68,068 | `0d4e23f1b5370d9342b91e9856acc5c4078952d0b657ae1da6c7c03c05e1dcfb` |
| [phillyfan972 412160](https://freesound.org/people/phillyfan972/sounds/412160/) | The crowd's roar, and one of its big cheers | 1,869,544 | `12b6c62344825a448e4a0bd27826cdb1e5be52ab2d3ef590d5322c9e072cf57e` |
| [trezz77 546676](https://freesound.org/people/trezz77/sounds/546676/) | The crowd's murmur | 1,436,315 | `5ab88b8652a92c00e42abf1c88512e4f647feb8ca346877d6ce36e59e6e41270` |
| [FoolBoyMedia 397435](https://freesound.org/people/FoolBoyMedia/sounds/397435/) | Cheers | 719,546 | `5f1b597019886073f9db2c5fdc75e090a45f577f2047a458b0dea2cb9e099a85` |
| [SoundsExciting 365132](https://freesound.org/people/SoundsExciting/sounds/365132/) | Cheers | 275,596 | `76e353f9e7f206655740bc1cfbe6372edad13a5765284c3681374c99abfee24b` |
| [deleted_user_2104797 324892](https://freesound.org/people/deleted_user_2104797/sounds/324892/) | Cheers from a few people | 873,022 | `c78afe6144cc8e0b39c944e91aaae7c2c07afa0261b2b55ad9dc18b85582a37c` |
| [mrrap4food 619007](https://freesound.org/people/mrrap4food/sounds/619007/) | The groan | 94,502 | `32329bd7d48b86cb152fa4419a1fad7a57008152277ddaac2b0e94bc3cd5ea31` |
| [Yuval 197435](https://freesound.org/people/Yuval/sounds/197435/) | Clapping in time | 1,580,616 | `30e9bfa7f2f542057a1ea0b539dae30139921f1cd4ad06b7b5ced05aec6c1036` |
| [BlindRainGames 396049](https://freesound.org/people/BlindRainGames/sounds/396049/) | The city round the street court | 1,678,389 | `92eba49bc4fc19edbba6759a34df7f839c54c25e7f37a8cc1f639ee71300f6d4` |
| [HoliznaCC0, Make Funk](https://freemusicarchive.org/music/holiznacc0/bassic/make-funk/), its first minute | Music for the menu, half time and the results: sixteen bars of it | 2,400,000 | `35a55b34385e7de9b44ae6d54e252047608a14eab34ba0f684c82c1eca1c90bb` |

One more is not from Freesound. The National Park Service of the United States says of its sound gallery (`https://www.nps.gov/subjects/sound/gallery.htm`): "The files are in the public domain and may be downloaded. Enjoy, and please give the appropriate credit." Taken on 24 Dec 2026.

| Recording | Used for | Address | Bytes | sha256 |
| --- | --- | --- | --- | --- |
| [Western gull, Golden Gate National Recreation Area, California](https://www.nps.gov/subjects/sound/sounds-western-gull.htm) | The gulls at the beach court | `https://www.nps.gov/nps-audiovideo/audiovideo/588a7add-3839-4eb9-86f1-66cfd867224a.mp3` | 77,956 | `2111fef320305ea601338b7ee2e0b9641af9d87c3ec258869f03be12c5fd51f2` |

The sea at the beach court is made from numbers by `surf()` in `tools/sound/build.py`. The park service's own short recording of the ocean (Olympic National Park) was only looked at, to see how much of each pitch the sea has. None of it is in the game.

The chime of a perfect release, the ticks of the last seconds, the ball leaving the hand and the drum in the stands are made in the game (`src/audio/synth.ts`), and so is the echo of each place (`src/audio/space.ts`).
