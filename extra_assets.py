"""Asset track unit 1: Game assets that ship (Intermediate, after Drafting).

Every lesson teaches with the usual steps and ends in an asset step: a
draft step with kind "asset". The learner gets a model (the editor's
ASSET space hands out built-in pieces), finishes it in Sovereign Asset
(/asset.html), downloads the .glb and brings it back. drafting.js reads
the binary glTF and grades the file: triangle counts, materials, texture
sizes and formats, world size in meters, ground contact, LOD copies.

Numbers in the lessons are measured, not invented: the built-in sedan
really is 1,523 triangles, 5 materials and 4.54 m long, and the finishes
described were run against a local build of Sovereign Asset
(tests/fixtures/asset-*.glb are those very files).
Rebuild with: python3 build_library.py
"""
from extra_web import C, W, M, O
from ladder_kit import NQ

KW = ["game", "asset", "assets", "3d", "model", "glb", "gltf", "sovereign"]


def A(prompt, body, tasks, howto, checks, explain, app="asset"):
    """An asset step: type draft, kind asset. app picks what the Open
    button launches: "asset" is /asset.html, "editor" the drawing app."""
    return {"type": "draft", "kind": "asset", "app": app, "prompt": prompt, "body": body,
            "tasks": tasks, "howto": howto, "checks": checks, "explain": explain}


def chk(label, hint=None, **kw):
    c = {"label": label}
    c.update(kw)
    if hint:
        c["hint"] = hint
    return c


# ---------------------------------------------------------------- A1

A1 = {"title": "Read the model like a print", "keywords": KW + ["triangles", "draw", "calls", "materials", "budget"], "steps": [
    C("A model is three numbers",
      "A game model is triangles (the shape), materials (how surfaces are painted) and textures (the images the paint comes from). Everything about whether a model is usable in a game starts from those three. Sovereign Asset reads them off any file the moment you load it: triangles, size in meters, texture size, file size, and draw calls."),
    C("Draw calls are the cost that hides",
      "Every separate mesh with its own material is one draw call: one round of setup the graphics chip does before it can draw. A thousand extra triangles are cheap. A dozen extra draw calls are not, because the setup cost repeats every frame. Two models with the same triangle count can differ five to one in cost just from draw calls."),
    C("The ASSET space",
      "The Sovereign Draft editor has a space for game pieces. Type ASSET and the drawing's feet give way to meters, because game engines read meters. The chip row has built-in pieces (SEDAN, SHOP, BIN), LEVEL for a whole sample block, and GLB, which downloads the current piece as a .glb file, the format games and Sovereign Asset both read."),
    W("Read the sedan",
      "The built-in sedan loads into Sovereign Asset and the tiles read: 1,523 triangles, 2.06 x 1.29 x 4.54 m, 256 px, 4 textures, 16 draw calls, 5 materials. Is this piece cheap or expensive?",
      ["Triangles: 1,523 against a ceiling of 40,000 for a game car. Very light.",
       "Size: 4.54 m long. A real sedan. The scale is right.",
       "Draw calls: 16, from 16 meshes sharing 5 materials. A finished game car targets 5 to 7. The cost here is not the triangles, it is the setup.",
       "Textures: four at 256 px. Tiny memory. This is a background car, not a hero car."],
      "Read triangles, meters, draw calls, textures. Each number answers a different question."),
    M("Which number says how much per-frame setup work a model costs?",
      ["Triangles", "Draw calls", "File size", "Texture count"], 1,
      "Each draw call is a round of state setup before drawing. Triangles are cheap by comparison."),
    NQ("A street scene shows {n} of these sedans, 16 draw calls each. How many draw calls do the cars cost per frame?",
       "Each car repeats its setup: {n} x 16 = {A} draw calls.",
       {"n": [3, 12, 1]}, "n*16", {"n": 6}),
    M("A finished car measures 31,000 triangles. The target is 30,000 and the ceiling is 40,000. What happens?",
      ["It fails the budget", "It passes: only a count over the ceiling fails", "It is rejected until it reaches exactly 30,000", "Triangles do not matter"], 1,
      "A target is the aim; the ceiling is the rule. 31,000 is near the target and under the ceiling, so it passes."),
    M("Why does the ASSET space use meters when the drawing uses feet?",
      ["Meters are more precise", "Game engines read 1 unit as 1 meter", "Feet are only for printing", "It does not; both use feet"], 1,
      "Game pieces live in the engine's world, and engines treat one unit as one meter."),
    A("Get the sedan and read its file.",
      "The editor hands out a real game piece. Download it and bring it back here: Prexis reads the same numbers off the file that Sovereign Asset shows in its tiles.",
      ["In the editor, open the ASSET space and place the built-in SEDAN.",
       "Download it with GLB. The file is sedan.glb.",
       "Drop sedan.glb on this step."],
      ["Open Sovereign Draft with the button above. Type ASSET and press Enter.",
       "Tap SEDAN in the chip row. The sedan appears in a meters space.",
       "Tap GLB. The browser downloads sedan.glb.",
       "Come back to this tab and drop sedan.glb below, or choose it."],
      [chk("A real mesh: at least 100 triangles, under the 40,000 ceiling", "Tap SEDAN before GLB. An empty space downloads an empty file.",
           tri={"min": 100, "max": 40000}),
       chk("At most 8 materials", "The built-in sedan carries 5. A file with dozens of materials is a different model.",
           mats={"min": 1, "max": 8}),
       chk("Car sized: longest side 3 to 6 meters", "The sedan is 4.54 m long. A toy-sized or building-sized file is the wrong piece.",
           sizeM={"min": 3, "max": 6}),
       chk("Named parts", "The sedan's nodes carry names like body, cabin and wheel. Names are how a game finds a part.",
           nodeMatch={"match": "body|cabin|wheel", "min": 1, "noun": "named car parts"})],
      "You just read a model the way a drafter reads a print: triangles, materials, meters, names. Every lesson from here starts with that read.",
      app="editor"),
]}

# ---------------------------------------------------------------- A2

A2 = {"title": "The finisher and the verdict", "keywords": KW + ["finish", "ready", "verdict", "webp", "clean", "normals"], "steps": [
    C("Finish any 3D model",
      "Sovereign Asset (/asset.html) is its own app: load a model, see what is wrong with it, finish it, download it. It opens GLB and glTF directly and converts FBX, OBJ, STL and more on load. Everything runs on your device. No file is uploaded anywhere."),
    C("What a finish fixes",
      "Run Finish and the broken geometry goes: triangles with no area, the same triangle twice, small pieces floating free of the model, shells turned inside out, small holes, missing normals. Then the model is set on the ground (lowest point at Y 0) and centered on X and Z. What was already right is kept; the finisher's rule is to fix only what is wrong."),
    C("READY is measured, not promised",
      "After the finish, every check runs again on the finished file after it is read back, the official glTF validator included. The verdict is READY only when every declared check passes. A failed check names the one thing that fixes it. NOT READY still lets you download; it just refuses to call the file done."),
    W("Read a finish log",
      "The sedan goes through Clean up and the log reads: removed 7 triangles with no area; no floating debris; no inside-out shells; set on the ground, centered; 4 textures converted. Verdict: READY. What happened?",
      ["Seven zero-area triangles were dead weight: drawn never, counted always. Gone.",
       "Debris and inside-out checks found nothing, so nothing was touched.",
       "The model was grounded and centered, the two placement rules every engine assumes.",
       "The textures were converted because the settings asked for WebP, the small format games and the web share."],
      "A log is the finish's receipt: what was wrong, what was done, what was left alone."),
    M("You load a model into Sovereign Asset. Where does the file go?",
      ["To a server for processing", "Nowhere: it is read and finished on your device", "To the game it is for", "Into your Prexis backup"], 1,
      "The page says it plainly: processed on this device, nothing uploaded."),
    M("A finish ends NOT READY. What does that mean?",
      ["The file is corrupt and lost", "A declared check failed on the finished file; the download still works", "The model is too big to finish", "You must pay for the full version"], 1,
      "READY is a measured verdict. NOT READY names the failing check and still lets you download."),
    NQ("A finish takes a {a} KB car to {b} KB. How many KB did it save?",
       "{a} minus {b} is {A} KB, most of it from texture conversion.",
       {"a": [300, 600, 20], "b": [100, 240, 20]}, "a-b", {"a": 440, "b": 160}),
    M("The finisher found nothing wrong with a part. What does it do to that part?",
      ["Rebuilds it anyway to be safe", "Leaves it alone", "Deletes it", "Flags it NOT READY"], 1,
      "Fix only what is wrong. A finish that touches healthy data is how models rot."),
    A("Clean the sedan and bring back the finished file.",
      "Your sedan.glb from the last lesson goes through its first finish. One setting proves you were there: the textures come back WebP, the small format, instead of the PNG they went in as.",
      ["Load sedan.glb into Sovereign Asset.",
       "Finish it as Clean up, with Texture format set to WebP.",
       "Download the finished file and drop it on this step."],
      ["Open Sovereign Asset with the button above. Press Load a 3D model and pick sedan.glb (or drop it on the page).",
       "Under Finish it as, tap Clean up. Open Settings and set Texture format to WebP (smallest, for web and games).",
       "Press Finish. The verdict card should read READY.",
       "Press Download sedan-builtin-finished.glb (the gold button), come back and drop that file below."],
      [chk("Every texture is WebP", "Open Settings under the preset and set Texture format to WebP, then run Finish again. The original sedan.glb has PNG textures, so dropping it unfinished fails here.",
           images={"min": 1, "format": "webp"}),
       chk("The model rests on the ground", "Set on the ground is on by default; do not untick it.",
           grounded={}),
       chk("The mesh survived: at least 100 triangles", "Clean up keeps every healthy triangle.",
           tri={"min": 100}),
       chk("Still at most 8 materials", "A finish never multiplies materials.",
           mats={"max": 8})],
      "First finish done: broken triangles gone, grounded, centered, textures in the game format, and a verdict that was measured on the file you hold. That loop, load, finish, read the verdict, is the whole craft."),
]}

# ---------------------------------------------------------------- A3

A3 = {"title": "Budgets, phones and distance copies", "keywords": KW + ["budget", "lod", "lods", "mobile", "phone", "triangles", "memory"], "steps": [
    C("A budget is a ceiling with a target",
      "Every preset in Sovereign Asset declares its budget. Game ready: 30,000 triangles and 1024 px textures. Mobile, mid phones: 20,000. Mobile, high end phones: 40,000 and 2048 px. The target is what the finish cuts toward; only going over the ceiling fails the check. A model already under budget is left alone."),
    C("Distance copies",
      "A car ten meters away fills a sliver of the screen; drawing all its triangles is waste. A finish with Distance copies (LODs) makes lighter copies of each big mesh: about half the triangles, then a fifth, named name_LOD0, name_LOD1, name_LOD2 in the same file. Unity builds a LOD Group from exactly that naming and swaps copies as the model shrinks on screen: LOD1 under 35 percent of screen height, LOD2 under 12, hidden under 2."),
    C("Texture memory",
      "A texture file is compressed; the graphics chip is not. A loaded texture unpacks to width x height x 4 bytes, plus about a third more for its mip chain, the ladder of smaller copies used at distance. A single 2048 px texture unpacks to about 21 MB. That is why phone presets cap textures at 1024 px."),
    W("The sedan goes mobile",
      "The sedan runs through Mobile, mid phones. The log reads: made distance copies of 1 mesh, 824 triangles at full detail, 661 as LOD1; 15 small meshes were left as they are. Why only one copy, and why 661?",
      ["Only meshes over 300 triangles get copies. The body qualifies; the 15 lamps, wheels and trims do not. A copy of a tiny mesh saves nothing.",
       "The simplifier cuts toward half but never past recognition: 661 is as low as the body goes before the shape would be damaged.",
       "A copy that would not come out clearly lighter is not made at all. Rules, not wishes."],
      "LODs are made where they pay and skipped where they would not."),
    NQ("A square texture is {s} px on each side. How many MB does it unpack to before its mip chain? (1 MB is 1,048,576 bytes; two decimals.)",
       "{s} x {s} x 4 bytes is {A} MB. Add about a third more for mips.",
       {"s": [256, 2048, 256]}, "s*s*4/1048576", {"s": 1024}),
    M("In Unity's naming, which copy shows when the model is under 35 percent of screen height?",
      ["name_LOD0", "name_LOD1", "name_LOD2", "The model hides"], 1,
      "LOD0 is full detail up close. LOD1 takes over under 35 percent, LOD2 under 12, hidden under 2."),
    M("Why does the finisher skip a LOD copy for a 120 triangle lamp?",
      ["Lamps never get LODs", "The copy would not be clearly lighter, so it would cost file size and save nothing", "120 is over the ceiling", "LODs only work on cars"], 1,
      "Below about 300 triangles a copy is pure overhead."),
    NQ("A mesh has {t} triangles at full detail. About how many does its LOD2 copy carry, at a fifth?",
       "{t} / 5 = {A} triangles.",
       {"t": [5000, 30000, 500]}, "t/5", {"t": 10000}, rnd=0),
    A("Finish the sedan for mid phones.",
      "Same sedan, tighter world. The phone preset keeps the budget, caps the textures and adds distance copies, and all three are measurable in the file you bring back.",
      ["Load sedan.glb into Sovereign Asset.",
       "Finish it as Mobile, mid phones.",
       "Download the finished file and drop it on this step."],
      ["Open Sovereign Asset with the button above, press Load a 3D model and pick sedan.glb.",
       "Under Finish it as, tap Mobile, mid phones. The preset already sets 20,000 triangles, 1024 px textures and two distance copies.",
       "Press Finish, then Download sedan-builtin-finished.glb.",
       "Drop that file below. The original sedan.glb has no _LOD1 copies, so the unfinished file fails here."],
      [chk("At least one mesh carries a _LOD1 distance copy", "Use the Mobile, mid phones preset (or set Distance copies to One or Two in Settings) and finish again.",
           lods={"min": 1}),
       chk("Base detail inside the phone budget: at most 20,000 triangles", "The ceiling is what the preset enforces; the sedan is far under it.",
           tri={"max": 20000}),
       chk("No texture over 1024 px", "The preset caps textures at 1024 px for phone memory.",
           images={"maxPx": 1024}),
       chk("The model rests on the ground", "Set on the ground stays on.",
           grounded={})],
      "One file now serves three distances, under a phone's budget, with its textures capped. That is what shipped means on mobile: measured, not hoped."),
]}

# ---------------------------------------------------------------- A4

A4 = {"title": "Real size or nothing", "keywords": KW + ["scale", "meters", "size", "ground", "building", "storey", "unity"], "steps": [
    C("Meters, not feet",
      "The drafting track measured in feet because prints do. Game assets measure in meters because engines do: one unit is one meter, everywhere, no setting. A door is about 2 m. A storey is about 4 m, which is the building preset's own rule. A sedan is 4.5 to 5 m. Learn those three and you can sanity-check any model at a glance."),
    C("One scene, one scale",
      "Wrong scale is the most common defect in generated models: a 0.95 m car, a 300 m shop. Alone each looks fine; next to each other the scene is a joke. Sovereign Asset's Size setting scales the model so the side you pick (height, length, width, or longest) measures the meters you type. Set on the ground then puts the lowest point at Y 0, and Center it zeroes X and Z. Engines assume all three."),
    W("Size the shop",
      "The built-in SHOP piece downloads at 8.80 x 6.93 x 8.25 m, nearly 7 m tall. Finished with Size set to Height 6, what comes out?",
      ["The scale factor is 6 / 6.93 = 0.87: every side shrinks by the same factor, because scaling one axis alone would smear the shape.",
       "8.80 m wide becomes 7.62. 8.25 m deep becomes 7.14. Height lands on 6.00 exactly.",
       "At 4 m per storey, 6 m reads as a generous single-storey shop with a parapet. The piece now stands next to the sedan at believable scale."],
      "Pick one axis, give it meters, and the whole model follows."),
    NQ("A piece is {c} m tall and the finish sets Height to {t} m. What is the scale factor? (Two decimals.)",
       "{t} / {c} = {A}. Every side multiplies by it.",
       {"c": [5, 12, 1], "t": [3, 8, 1]}, "t/c", {"c": 7, "t": 6}),
    M("A four storey apartment block should stand about how tall?",
      ["4 m", "8 m", "16 m", "40 m"], 2,
      "About 4 m per storey: 4 x 4 = 16 m."),
    M("What does Set on the ground do?",
      ["Adds a ground plane mesh", "Moves the model so its lowest point sits at Y 0", "Flattens the model", "Deletes everything below Y 0"], 1,
      "It moves the model, nothing else. Engines place things assuming the origin is at the feet."),
    M("A loaded scene has a 0.95 m car parked by a correctly sized shop. Who notices?",
      ["Nobody; scale is relative", "Everyone: the car reads as a toy the moment anything else is in frame", "Only the physics engine", "Only on mobile"], 1,
      "Scale bugs hide in isolation and scream in company. One scene, one scale."),
    A("Size the shop and finish it as a building.",
      "A second piece from the editor, this time through the building finish: Size first, then walls, ground and center, and a file you can stand next to the sedan.",
      ["In the editor's ASSET space, place the SHOP and download it with GLB (the file is storefront.glb).",
       "In Sovereign Asset, finish it as Unity building with Size set to Height, 6 meters.",
       "Download the finished file and drop it on this step."],
      ["Open Sovereign Draft with the button above. Type ASSET, tap SHOP, tap GLB. The browser downloads storefront.glb.",
       "Open sovereign-draft-one.vercel.app/asset.html in another tab (the same page lessons 2 and 3 used). Load storefront.glb.",
       "Tap Unity building. Open Settings, set Size to Height and type 6 in the meters box.",
       "Press Finish, then Download shop-builtin-finished.glb, come back and drop it below."],
      [chk("The building stands 6 meters tall, give or take 30 cm", "Set Size to Height and 6 in Settings, then finish again. The raw storefront.glb is 6.93 m tall, so the unfinished file fails here.",
           sizeM={"axis": "height", "min": 5.7, "max": 6.3}),
       chk("It rests on the ground", "Set on the ground stays ticked.",
           grounded={}),
       chk("Inside the building budget: at most 8,000 triangles", "The shop is a few hundred; buildings cap at 8,000.",
           tri={"max": 8000}),
       chk("No texture over 2048 px", "The Unity building preset caps textures at 2048 px.",
           images={"maxPx": 2048})],
      "Sedan at 4.5 m, shop at 6 m, both grounded and centered: two pieces that can share a street. Unit 2 starts finishing rougher models, where the walls themselves need repair.",
      app="editor"),
]}


def add(courses, picks):
    courses.append({
        "id": "assets", "subject": "Game assets", "level": "Intermediate", "title": "Game assets that ship",
        "track": "drafting", "prereq": "drafting", "rev": "2026-12-01",
        "blurb": "Read any 3D model like a drafter reads a print: triangles, draw calls, textures, meters. Then finish real pieces in Sovereign Asset until the verdict reads READY.",
        "units": [{"title": "Read a model", "lessons": [A1, A2, A3, A4]}],
        "soon": [{"title": "Finish it", "lessons": ["Walls, windows and buildings", "Baked light and the shared standard", "Surface maps and texel density", "The 3D print check"]},
                 {"title": "Ship it for a game", "lessons": ["The car contract", "Wheels, pivots and the mask", "Touch up by hand", "Capstone: a street corner"]}],
    })
    picks.append({"label": "Game assets", "course": "assets", "u": 0, "l": 0, "topic": "Game assets"})
