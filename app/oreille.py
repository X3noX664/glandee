# L'oreille de Glandée : écoute sur ce PC, avec le moteur de Hermes (faster-whisper).
# Deux modes. "cle" : les mots « Hermès hacking » sont-ils au début ? (petit modèle, son jamais écrit sur le disque)
#             "phrase" : transcrire une phrase de session (modèle plus précis).
# Une ligne JSON reçue = une ligne JSON rendue. S'arrête quand Glandée s'arrête.
import base64
import ctypes
import gc
import json
import re
import sys
import unicodedata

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
# « Hermès hacking » en tête de phrase, avec les déformations de l'accent (« Damès hacking », « Hermès à king »).
# « Hermès » sans « hacking » ne déclenche rien.
CLE = re.compile(r"^(?:(?:he|hey|eh|et|ok|okay|dis|allo) )*(?:[dl] ?)?h?[ae]r*e?mes+e?s? (?:[hs]?a[ck]+h?ing?s?|[hs]?a k+ing?s?)\b ?(.*)$")


def plat(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


try:
    import numpy as np
    from faster_whisper import WhisperModel
    from faster_whisper.vad import VadOptions, get_speech_timestamps
except Exception as e:
    dire({"pret": False, "erreur": f"{type(e).__name__} : {e}"[:300]})
    sys.exit(1)

modeles = {}


def modele(nom, coeurs):
    if nom not in modeles:
        modeles[nom] = WhisperModel(nom, device="cpu", compute_type="int8", download_root=sys.argv[1], cpu_threads=coeurs)
    return modeles[nom]


def cle(d):
    son = np.frombuffer(base64.b64decode(d["pcm"]), np.int16).astype("float32") / 32768
    voix = get_speech_timestamps(son, VadOptions(min_silence_duration_ms=300))
    if not voix:  # clavier, souris, souffle : on ne réveille même pas le modèle
        return {"reveil": False}
    debut = max(0, voix[0]["start"] - 3200)
    morceaux, _ = modele("base", 2).transcribe(
        son[debut:debut + 48000], language="fr", beam_size=1, temperature=0, without_timestamps=True, max_new_tokens=24,
        condition_on_previous_text=False, initial_prompt="Hermès hacking, note ça.", chunk_length=4)
    m = CLE.match(plat(" ".join(x.text for x in morceaux)))
    if m and re.match(r"s?top+e?r?\b", m.group(1)):  # « Hermès hacking stop » alors qu'on n'écoute déjà plus
        return {"reveil": False}
    # Rien derrière et son court : tu as seulement appelé. Sinon, il y a une phrase à noter.
    return {"reveil": bool(m), "seul": bool(m) and not m.group(1) and (voix[-1]["end"] - voix[0]["start"]) < 38400}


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
            modele(*{"cle": ("base", 2), "phrase": ("small", 4)}[d["quoi"]])
            r = {}
        elif d["mode"] == "alleger":  # fin de session : rend la mémoire du gros modèle
            modeles.pop("small", None)
            gc.collect()
            r = {}
        else:
            r = cle(d) if d["mode"] == "cle" else phrase(d)
        dire({"id": d["id"], **r})
    except Exception as e:
        dire({"id": d["id"], "erreur": f"{type(e).__name__} : {e}"[:300]})
