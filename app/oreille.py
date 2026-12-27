# L'oreille de Glandée : écoute sur ce PC, avec le moteur de Hermes (faster-whisper).
# Une ligne JSON reçue = une ligne JSON rendue. S'arrête quand Glandée s'arrête.
import ctypes
import gc
import json
import re
import sys

sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")
try:  # priorité basse : ton jeu ou ta machine TryHackMe passe avant
    ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
except Exception:
    pass


def dire(d):
    print(json.dumps(d, ensure_ascii=False), flush=True)


# Ce que Whisper invente quand il n'y a que du bruit.
FANTOMES = re.compile(r"^\W*(sous-titr\w*.*|.*amara\.org.*|merci d.avoir regard\w*.*|abonne[zr]\W?.*|\W*)$", re.I)
try:
    from faster_whisper import WhisperModel
except Exception as e:
    dire({"pret": False, "erreur": f"{type(e).__name__} : {e}"[:300]})
    sys.exit(1)

modeles = {}


def modele(nom, coeurs):
    if nom not in modeles:
        modeles[nom] = WhisperModel(nom, device="cpu", compute_type="int8", download_root=sys.argv[1], cpu_threads=coeurs)
    return modeles[nom]


def phrase(d):
    morceaux, _ = modele("small", 4).transcribe(
        d["fichier"], language="fr", beam_size=5, vad_filter=True, vad_parameters={"min_silence_duration_ms": 500},
        condition_on_previous_text=False, initial_prompt=d.get("vocabulaire") or None)
    texte = " ".join(m.text.strip() for m in morceaux if not (m.no_speech_prob > 0.6 and m.avg_logprob < -1.0))
    return {"texte": "" if FANTOMES.match(texte) else texte.strip()}


dire({"pret": True})
for ligne in sys.stdin:
    d = json.loads(ligne)
    try:
        if d["mode"] == "charger":
            modele("small", 4)
            r = {}
        elif d["mode"] == "alleger":  # fin de session : rend la mémoire du gros modèle
            modeles.pop("small", None)
            gc.collect()
            r = {}
        else:
            r = phrase(d)
        dire({"id": d["id"], **r})
    except Exception as e:
        dire({"id": d["id"], "erreur": f"{type(e).__name__} : {e}"[:300]})
