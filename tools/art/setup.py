# Step 1 of the art pipeline: the MPFB add-on and the MakeHuman system assets (CC0), unpacked
# into the project's own Blender folder. Safe to run again: it only does what is missing.
#
#   npm run art:setup
import os
import shutil
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from common import DOWNLOADS, MPFB_MODULE, enable_mpfb, need_file, say, unzip_into, user_dir

MPFB_ZIP = os.path.join(DOWNLOADS, "mpfb", "add-on-mpfb-v2.0.18.zip")
MPFB_SHA = "c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad"
PACK_ZIP = os.path.join(DOWNLOADS, "system-assets", "makehuman_system_assets_cc0.zip")
PACK_SHA = "b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107"


def install_addon():
    # Unpacked straight into place. Blender's own installer renames a folder as its last step,
    # which Windows refuses while a virus scanner still has the new files open.
    target = os.path.join(user_dir(), "extensions", "user_default", "mpfb")
    manifest = os.path.join(target, "blender_manifest.toml")
    if os.path.isfile(manifest) and 'version = "2.0.18"' in open(manifest, encoding="utf-8").read():
        say("MPFB 2.0.18 is already in place")
        return
    need_file(MPFB_ZIP, MPFB_SHA)
    if os.path.isdir(target):
        shutil.rmtree(target)
    unzip_into(MPFB_ZIP, target)
    say("MPFB 2.0.18 unpacked")


def install_pack(mpfb):
    from importlib import import_module

    location = import_module(MPFB_MODULE + ".services.locationservice").LocationService
    data = location.get_user_data()
    marker = os.path.join(data, "packs", "makehuman_system_assets.json")
    if os.path.isfile(marker):
        say("System assets are already in place")
    else:
        need_file(PACK_ZIP, PACK_SHA)
        unzip_into(PACK_ZIP, data)
        say("System assets unpacked into", data)
    kinds = sorted(d for d in os.listdir(data) if os.path.isdir(os.path.join(data, d)))
    for kind in kinds:
        say(f"  {kind}: {len(os.listdir(os.path.join(data, kind)))}")


install_addon()
bpy.ops.preferences.addon_refresh()
mpfb = enable_mpfb()
say("MPFB loaded in Blender", bpy.app.version_string)
install_pack(mpfb)
