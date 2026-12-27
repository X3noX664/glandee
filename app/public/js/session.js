// Le bouton Session : écouter, montrer que ça écoute, dire les corrections, puis le bilan.
const $ = (s) => document.querySelector(s);

// ---------- La voix qui corrige ----------
function voixFrancaise() {
  const v = speechSynthesis.getVoices().filter((x) => x.lang === 'fr-FR');
  return v.find((x) => /vivienne|denise/i.test(x.name)) ?? v[0] ?? speechSynthesis.getVoices().find((x) => x.lang.startsWith('fr')) ?? null;
}
speechSynthesis.getVoices(); // Edge les charge à la première demande

export function creerSession({ appel, dire, elt, aller }) {
  let micro = null, etat = { active: false }, minuteur = null, muet = 0;
  const bouton = $('#session'), detail = $('#session-etat');

  function parler(texte) {
    const v = voixFrancaise(); if (!v || !micro) return;
    const p = new SpeechSynthesisUtterance(texte.slice(0, 260)); p.voice = v; p.lang = v.lang; p.rate = 1.1;
    micro.noeud.port.postMessage({ sourd: true }); // elle ne s'écoute pas elle-même
    let fini = false; const fin = () => { if (fini) return; fini = true; setTimeout(() => micro?.noeud.port.postMessage({ sourd: false }), 250); };
    p.onend = fin; p.onerror = fin; setTimeout(fin, 25000);
    window.glandeeVoix = [...(window.glandeeVoix ?? []), texte]; speechSynthesis.speak(p);
  }

  async function demarrer() {
    bouton.disabled = true;
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      const ctx = new AudioContext({ sampleRate: 16000 }); await ctx.audioWorklet.addModule('/js/micro.js');
      const noeud = new AudioWorkletNode(ctx, 'micro'), coupe = ctx.createGain(); coupe.gain.value = 0;
      ctx.createMediaStreamSource(flux).connect(noeud).connect(coupe).connect(ctx.destination);
      const piste = flux.getAudioTracks()[0]; micro = { flux, ctx, noeud, nom: piste.label }; muet = performance.now();
      noeud.port.onmessage = ({ data: d }) => {
        if (d.pcm) envoyer(d.pcm);
        if ('niveau' in d) {
          $('#niveau').style.scale = `${Math.max(0.04, Math.min(1, (d.niveau + 60) / 50)).toFixed(2)} 1`;
          if (d.niveau > -70) muet = Infinity; else if (performance.now() - muet > 20000) { muet = Infinity; dire(`Je n'entends rien du tout. Micro utilisé : ${micro.nom}`, null, 20000); }
        }
        if (d.fini) micro?.surFini?.();
      };
      piste.onended = () => { dire('Le micro a été débranché. Tes phrases déjà dites sont enregistrées.', null, 20000); parler('Le micro est coupé.'); arreter(); };
      montrer(await appel('/api/session/debut', {}));
      dire(`Je t'écoute (${micro.nom}). Dis « fin de session » pour finir.`);
    } catch (e) {
      couper(); dire(e.name === 'NotAllowedError' ? "Edge n'a pas le droit d'utiliser le micro. Autorise-le dans la fenêtre, puis reclique." : e.name === 'NotFoundError' ? 'Aucun micro trouvé.' : e.message, null, 12000);
    } finally { bouton.disabled = false; }
  }

  // Une phrase ne se perd pas si le serveur tousse : on réessaie, dans l'ordre.
  let file = Promise.resolve();
  function envoyer(pcm) {
    file = file.then(async () => {
      for (let i = 0; i < 40; i++) {
        try { const r = await fetch('/api/session/son', { method: 'POST', headers: { 'Content-Type': 'audio/pcm', 'X-Glandee': '1' }, body: pcm }); if (r.ok) return; if (r.status === 409) { await appel('/api/session/debut', {}); continue; } if (r.status < 500) return; } catch { /* serveur injoignable */ }
        if (i === 2) dire('Le serveur local ne répond pas. Je garde tes phrases et je réessaie.', null, 20000);
        await new Promise((ok) => setTimeout(ok, 1500));
      }
    });
  }
  function couper() { micro?.flux.getTracks().forEach((t) => { t.onended = null; t.stop(); }); micro?.ctx.close(); micro = null; }
  async function arreter() {
    if (micro) { await new Promise((ok) => { micro.surFini = ok; micro.noeud.port.postMessage({ finir: true }); setTimeout(ok, 500); }); couper(); }
    await file; try { montrer(await appel('/api/session/fin', {})); } catch (e) { dire(e.message); }
  }

  function montrer(e) {
    etat = e; clearInterval(minuteur);
    document.body.classList.toggle('en-session', Boolean(e.active));
    bouton.textContent = e.active ? 'Fin de session' : 'Session'; bouton.setAttribute('aria-pressed', String(Boolean(e.active)));
    detail.hidden = !e.active; if (!e.active) return;
    const ecrire = () => { const m = Math.floor((Date.now() - Date.parse(e.debut)) / 60000); $('#session-texte').textContent = !micro ? 'Micro coupé, clique pour reprendre' : `${m} min · ${e.notes} note${e.notes > 1 ? 's' : ''}${e.attente ? ` · ${e.attente} à écouter` : ''}`; };
    ecrire(); minuteur = setInterval(ecrire, 15000);
    detail.classList.toggle('souci', Boolean(e.erreur) || !micro); detail.title = e.erreur || (micro ? `Micro : ${micro.nom}${e.entendu ? `\nDernière phrase : ${e.entendu}` : ''}` : '');
  }
  bouton.onclick = () => (etat.active && micro ? arreter() : demarrer());
  detail.onclick = () => { if (!micro) demarrer(); };

  // ---------- Bilan ----------
  function bilan(b) {
    const z = $('#bilan-corps'), bloc = (titre, enfants) => (enfants.length ? elt('section', {}, elt('h2', { textContent: titre }), ...enfants) : null);
    const fermer = () => $('#bilan').close(), noteB = (id, titre, plus) => elt('button', { type: 'button', className: 'lien-note', onclick: () => { fermer(); aller(id); } }, elt('strong', { textContent: titre }), plus ? elt('span', { textContent: plus }) : null);
    const li = (t) => elt('p', { textContent: t });
    const min = b.debut ? Math.max(1, Math.round((Date.parse(b.fin) - Date.parse(b.debut)) / 60000)) : 0;
    $('#bilan-titre').textContent = b.notes.length ? `${b.notes.length} note${b.notes.length > 1 ? 's' : ''} en ${min} min${b.sujet ? `, ${b.sujet}` : ''}` : 'Aucune note cette fois';
    const teste = elt('button', { type: 'button', textContent: 'Teste-moi (3 questions)' });
    teste.onclick = async () => {
      teste.disabled = true; teste.textContent = 'Je prépare 3 questions…';
      try { const { questions } = await appel('/api/session/questions', {}); teste.replaceWith(...questions.map((q) => { const d = elt('details', {}, elt('summary', { textContent: q.q }), elt('p', { textContent: q.r })); return d; })); } catch (e) { teste.disabled = false; teste.textContent = 'Réessayer'; dire(e.message); }
    };
    z.replaceChildren(...[
      bloc('À retenir', b.retenir.map(li)),
      bloc('Corrigé', b.corrections.map((c) => noteB(c.id, c.juste, c.faux ? `Tu avais dit : ${c.faux}` : ''))),
      bloc('Encore flou', [...b.flou.map(li), ...b.revoir.map((t) => li(`À revoir : ${t}`))]),
      bloc('Notes', b.notes.map((n) => noteB(n.id, n.titre, n.fusion ? 'complétée' : ''))),
      bloc('Liens faits', b.liens.map((l) => li(`${l.titreDe} → ${l.titreVers} : ${l.raison}`))),
      bloc('Nouveau', b.nouveaux.map(li)),
      bloc('Écarté, rien à apprendre dedans', b.ecartees.map((e) => { const p = elt('p', {}, `« ${e.texte} » `); p.append(elt('button', { type: 'button', textContent: 'Garder', onclick: async (x) => { try { await appel(`/api/notes/${e.id}/restaurer`, {}); x.target.replaceWith('gardée'); } catch (err) { dire(err.message); } } })); return p; })),
      b.enAttente ? li(`${b.enAttente} phrase(s) encore à ranger : elles sont enregistrées et se rangeront seules.`) : null,
      b.erreur ? li(`Résumé indisponible (${b.erreur}). Tes notes sont enregistrées.`) : null,
      b.notes.length ? elt('div', { className: 'teste' }, teste) : null,
    ].filter(Boolean));
    if (!$('#bilan').open) $('#bilan').showModal(); $('#bilan').scrollTop = 0;
  }
  $('#bilan-fermer').onclick = () => $('#bilan').close();

  // En session, silence : seules une correction ou une question se disent à voix haute.
  function surRangee(faits) { if (!etat.active) return; for (const f of faits) { const t = f.correction?.juste || f.correction?.doute; if (t) parler(t); } }
  return {
    montrer, surRangee, bilan, get active() { return Boolean(etat.active); }, get micro() { return micro; },
    finDemandee() { if (micro) { couper(); } dire('Fin de session. Je prépare ton bilan.', null, 15000); },
  };
}
