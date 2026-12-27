// Ctrl+Alt+G ouvre l'écoute, Ctrl+Alt+G la ferme. Le micro n'est ouvert qu'entre les deux. Une note est confirmée, une question reçoit la réponse du prof.
const $ = (s) => document.querySelector(s);

function voixFrancaise() {
  const v = speechSynthesis.getVoices().filter((x) => x.lang === 'fr-FR');
  return v.find((x) => /vivienne|denise/i.test(x.name)) ?? v[0] ?? speechSynthesis.getVoices().find((x) => x.lang.startsWith('fr')) ?? null;
}
speechSynthesis.getVoices(); // Edge les charge à la première demande

export function creerSession({ appel, dire, elt, aller }) {
  let micro = null, etat = { active: false }, minuteur = null, muet = 0, tuParles = false, depuis = 0, voix = 0, panneDite = null;
  const bouton = $('#session'), detail = $('#session-etat');
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

  // ---------- Sa voix ----------
  // Une phrase à la fois, jamais par-dessus toi. Plusieurs « c'est noté » en attente n'en font qu'un.
  // Pendant qu'elle parle, le micro reste ouvert : si tu enchaînes, rien n'est perdu. Son écho est retiré du texte ensuite.
  const aDire = [], dites = []; let parleur = null;
  // Les options se disent, elles ne se lisent pas : « -sV » devient « tiret s V ».
  const oral = (t) => t.replace(/(^|\s)--?(?=[a-z])([a-z]{1,3}\b)/gi, (_, a, o) => `${a}tiret ${[...o].join(' ')}`).replace(/(^|\s)--(?=[a-z])/gi, '$1tiret tiret ');
  function parler(texte, { court = false, prof = false, vite = false } = {}) {
    if (court && aDire.some((d) => d.court)) return;
    if (vite) for (let i = aDire.length - 1; i >= 0; i--) if (aDire[i].vite) aDire.splice(i, 1); // une annonce remplace la précédente et passe devant
    aDire[vite ? 'unshift' : 'push']({ texte: texte.slice(0, 600), court, prof, vite }); parleur ??= direTout().finally(() => { parleur = null; });
  }
  async function direTout() {
    while (aDire.length) {
      if (aDire[0].vite && tuParles) { aDire.shift(); continue; } // tu as déjà commencé : l'annonce ne sert plus à rien
      for (let i = 0; i < 60 && tuParles; i++) await pause(150);
      const d = aDire.shift(), v = voixFrancaise(); if (!v) continue;
      const dite = { texte: d.texte, de: performance.now(), a: Infinity }; dites.push(dite); if (dites.length > 20) dites.shift(); voix = dite.de; enCours = d;
      await new Promise((ok) => {
        const p = new SpeechSynthesisUtterance(oral(d.texte)); p.voice = v; p.lang = v.lang; p.rate = 1.15; p.onend = ok; p.onerror = (e) => { if (!/interrupted|canceled/.test(e.error)) window.glandeeErreurVoix = e.error; ok(); }; setTimeout(ok, 25000);
        window.glandeeVoix = [...(window.glandeeVoix ?? []), d.texte]; speechSynthesis.speak(p);
      });
      dite.a = performance.now() + 600; enCours = null; await pause(150);
      // Sans casque, le micro a suivi sa voix : on ferme ce morceau pour que ta réponse ne soit pas collée dedans.
      if (!d.vite && !aDire.length && tuParles && depuis > voix && depuis - voix < 1000) micro?.noeud.port.postMessage({ couper: true });
    }
  }
  let enCours = null;
  function seTaire() { for (let i = aDire.length - 1; i >= 0; i--) if (aDire[i].prof) aDire.splice(i, 1); if (enCours?.prof) speechSynthesis.cancel(); }

  // ---------- Micro ----------
  let ouverture = null;
  const ouvrirMicro = () => (micro ? Promise.resolve(micro) : (ouverture ??= vraimentOuvrir().finally(() => { ouverture = null; })));
  async function vraimentOuvrir() {
    const flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const ctx = new AudioContext({ sampleRate: 16000 }); await ctx.audioWorklet.addModule('/js/micro.js');
    const noeud = new AudioWorkletNode(ctx, 'micro'), coupe = ctx.createGain(); coupe.gain.value = 0;
    ctx.createMediaStreamSource(flux).connect(noeud).connect(coupe).connect(ctx.destination);
    const piste = flux.getAudioTracks()[0]; micro = { flux, ctx, noeud, nom: piste.label }; muet = performance.now();
    noeud.port.onmessage = ({ data: d }) => {
      if (d.pcm) { const fin = performance.now(), debut = fin - d.pcm.byteLength / 32; envoyer(d.pcm, dites.filter((x) => x.de < fin && x.a > debut).map((x) => x.texte).join(' ')); }
      if ('niveau' in d) {
        if (d.parle && !tuParles) depuis = performance.now(); tuParles = d.parle; $('#niveau').style.scale = `${Math.max(0.04, Math.min(1, (d.niveau + 60) / 50)).toFixed(2)} 1`;
        if (d.niveau > -70) muet = Infinity; else if (performance.now() - muet > 20000) { muet = Infinity; dire(`Je n'entends rien du tout. Micro utilisé : ${micro.nom}`, null, 20000); }
      }
      if (d.fini) micro?.surFini?.();
    };
    piste.onended = () => { fermerMicro(); montrer(etat); dire('Le micro a été débranché. Tes phrases déjà dites sont enregistrées.', null, 20000); parler('Le micro est coupé.'); };
    // Sans clic, le navigateur peut laisser le son en pause : le premier geste le débloque.
    if (ctx.state === 'suspended') { const go = () => ctx.resume(); addEventListener('pointerdown', go, { once: true }); addEventListener('keydown', go, { once: true }); }
    return micro;
  }
  function fermerMicro() { micro?.flux.getTracks().forEach((t) => { t.onended = null; t.stop(); }); micro?.ctx.close(); micro = null; tuParles = false; }
  const raconter = (e) => dire(e.name === 'NotAllowedError' ? "Edge n'a pas le droit d'utiliser le micro. Autorise-le, puis refais Ctrl+Alt+G." : e.name === 'NotFoundError' ? 'Aucun micro trouvé.' : e.message, null, 12000);

  // Une phrase ne se perd pas si le serveur tousse : on réessaie, dans l'ordre.
  let file = Promise.resolve();
  const poster = (ou, pcm, echo = '') => fetch(ou, { method: 'POST', headers: { 'Content-Type': 'audio/pcm', 'X-Glandee': '1', ...(echo ? { 'X-Echo': encodeURIComponent(echo) } : {}) }, body: pcm });
  function envoyer(pcm, echo) {
    file = file.then(async () => {
      for (let i = 0; i < 40 && etat.active; i++) {
        try { const r = await poster('/api/session/son', pcm, echo); if (r.ok || (r.status < 500 && r.status !== 409)) return; if (r.status === 409) return; } catch { /* serveur injoignable */ }
        if (i === 2) dire('Le serveur local ne répond pas. Je garde tes phrases et je réessaie.', null, 20000);
        await pause(1500);
      }
    });
  }

  // ---------- Ctrl+Alt+G ----------
  let enCoursDe = Promise.resolve(), voulu = false;
  // Un appui pendant l'ouverture ou la fermeture n'est pas perdu : il attend son tour.
  function basculer() { voulu = !voulu; const v = voulu; enCoursDe = enCoursDe.then(() => (v === etat.active ? null : v ? demarrer() : arreter())); return enCoursDe; }
  async function demarrer() {
    seTaire(); // tu veux parler : le prof s'arrête tout de suite
    try {
      await ouvrirMicro(); montrer(await appel('/api/session/debut', {})); if ($('#bilan').open) $('#bilan').close();
      parler('Début de question.', { vite: true }); dire(`Je t'écoute (${micro.nom}). Ctrl+Alt+G pour fermer.`);
    } catch (e) { voulu = false; fermerMicro(); montrer(etat); raconter(e); parler("Je n'arrive pas à ouvrir le micro."); }
  }
  async function arreter() {
    if (micro) await new Promise((ok) => { micro.surFini = ok; micro.noeud.port.postMessage({ finir: true }); setTimeout(ok, 500); }); // ta dernière phrase part avant la coupure
    fermerMicro(); parler('Fin de demande.', { vite: true });
    await file; try { montrer(await appel('/api/session/fin', {})); } catch (e) { dire(e.message); }
  }

  function montrer(e) {
    if (Boolean(e.active) !== Boolean(etat.active)) voulu = Boolean(e.active);
    etat = { ...e, active: Boolean(e.active) }; clearInterval(minuteur);
    document.body.classList.toggle('en-session', Boolean(e.active));
    bouton.textContent = e.active ? 'Fermer' : 'Parler'; bouton.setAttribute('aria-pressed', String(Boolean(e.active)));
    const ecrire = () => {
      const m = Math.floor((Date.now() - Date.parse(e.debut)) / 60000);
      $('#session-texte').textContent = e.active ? (!micro ? 'Micro coupé, clique pour reprendre' : `${m || 0} min · ${e.notes ?? 0} note${e.notes > 1 ? 's' : ''}${e.questions ? ` · ${e.questions} question${e.questions > 1 ? 's' : ''}` : ''}${e.reflechit ? ' · je réfléchis' : e.attente ? ` · ${e.attente} à écouter` : ''}`) : 'Ctrl+Alt+G';
    };
    ecrire(); if (e.active) minuteur = setInterval(ecrire, 15000);
    detail.classList.toggle('souci', Boolean(e.active && (e.erreur || !micro)));
    detail.title = e.active ? e.erreur || (micro ? `Micro : ${micro.nom}${e.entendu ? `\nDernière phrase : ${e.entendu}` : ''}` : '') : 'Micro fermé. Ctrl+Alt+G marche depuis n\'importe quelle fenêtre.';
  }
  bouton.onclick = basculer;
  detail.onclick = () => { if (!etat.active) basculer(); else if (!micro) demarrer(); };

  // ---------- Bilan ----------
  function bilan(b) {
    if (b.court || etat.active) return;
    const z = $('#bilan-corps'), bloc = (titre, enfants) => (enfants.length ? elt('section', {}, elt('h2', { textContent: titre }), ...enfants) : null);
    const fermer = () => $('#bilan').close(), noteB = (id, titre, plus) => elt('button', { type: 'button', className: 'lien-note', onclick: () => { fermer(); aller(id); } }, elt('strong', { textContent: titre }), plus ? elt('span', { textContent: plus }) : null);
    const li = (t) => elt('p', { textContent: t });
    const min = b.debut ? Math.max(1, Math.round((Date.parse(b.fin) - Date.parse(b.debut)) / 60000)) : 0;
    $('#bilan-titre').textContent = b.notes.length ? `${b.notes.length} note${b.notes.length > 1 ? 's' : ''} en ${min} min${b.sujet ? `, ${b.sujet}` : ''}` : b.questions?.length ? `${b.questions.length} question${b.questions.length > 1 ? 's' : ''}, aucune note` : 'Aucune note cette fois';
    const teste = elt('button', { type: 'button', textContent: 'Teste-moi (3 questions)' });
    teste.onclick = async () => {
      teste.disabled = true; teste.textContent = 'Je prépare 3 questions…';
      try { const { questions } = await appel('/api/session/questions', {}); teste.replaceWith(...questions.map((q) => { const d = elt('details', {}, elt('summary', { textContent: q.q }), elt('p', { textContent: q.r })); return d; })); } catch (e) { teste.disabled = false; teste.textContent = 'Réessayer'; dire(e.message); }
    };
    z.replaceChildren(...[
      bloc('À retenir', b.retenir.map(li)),
      bloc('Corrigé', b.corrections.map((c) => noteB(c.id, c.juste, c.faux ? `Tu avais dit : ${c.faux}` : ''))),
      bloc('Tes questions', (b.questions ?? []).map((q) => elt('details', {}, elt('summary', { textContent: q.q }), elt('p', { textContent: q.r })))),
      bloc('Encore flou', [...b.flou.map(li), ...b.revoir.map((t) => li(`À revoir : ${t}`))]),
      bloc('Notes', b.notes.map((n) => noteB(n.id, n.titre, n.fusion ? 'complétée' : ''))),
      bloc('Liens faits', b.liens.map((l) => li(`${l.titreDe} → ${l.titreVers} : ${l.raison}`))),
      bloc('Nouveau', b.nouveaux.map(li)),
      bloc('Écarté, rien à apprendre dedans', b.ecartees.map((e) => { const p = elt('p', {}, `« ${e.texte} » `); if (e.id) p.append(elt('button', { type: 'button', textContent: 'Garder', onclick: async (x) => { try { await appel(`/api/notes/${e.id}/restaurer`, {}); x.target.replaceWith('gardée'); } catch (err) { dire(err.message); } } })); return p; })),
      b.enAttente ? li(`${b.enAttente} phrase(s) encore à ranger : elles sont enregistrées et se rangeront seules.`) : null,
      b.erreur ? li(`Résumé indisponible (${b.erreur}). Tes notes sont enregistrées.`) : null,
      b.notes.length ? elt('div', { className: 'teste' }, teste) : null,
    ].filter(Boolean));
    if (!$('#bilan').open) $('#bilan').showModal(); $('#bilan').scrollTop = 0;
  }
  $('#bilan-fermer').onclick = () => $('#bilan').close();

  // Confirmer, corriger, ou annoncer un nouveau domaine : une seule phrase courte par note dictée.
  function surRangee({ faits, dictee, relance }) {
    if (!dictee) return; panneDite = null;
    const c = faits.map((f) => f.correction).find(Boolean), neuf = [...new Set(faits.flatMap((f) => f.crees))];
    if (c?.juste) parler(`C'est noté, mais corrigé. ${c.juste}`);
    else if (c?.doute) parler(`C'est noté, mais j'ai un doute. ${c.doute}`);
    else if (neuf.length) parler(`OK, c'est noté. Nouveau ${neuf.join(' et ').replace(/\s*[«»]\s*/g, ' ').trim()}.`);
    else parler("OK, c'est noté.", { court: true });
    if (relance) { bulle(relance, ''); parler(relance, { prof: true }); }
  }

  // ---------- Le prof ----------
  // Ce qu'il dit s'écrit aussi : une commande se lit mieux qu'elle ne s'écoute.
  function bulle(texte, question = null) {
    if (question !== null) { $('#prof-question').textContent = question; $('#prof-question').hidden = !question; $('#prof-texte').textContent = ''; }
    $('#prof-texte').append(($('#prof-texte').textContent ? ' ' : '') + texte); $('#prof').hidden = false; $('#prof').scrollTop = 1e6;
  }
  $('#prof-fermer').onclick = () => { $('#prof').hidden = true; seTaire(); };
  function surProf({ phrase, question }) { if (!phrase) return; bulle(phrase, question); parler(phrase, { prof: true }); }
  // L'IA ne répond pas : ta phrase est sauvée, et tu dois le savoir. Une seule fois.
  function panne(e) { if (!etat.active || !e?.erreur || !e.prochain || panneDite) return; panneDite = e.erreur; parler('Ta phrase est enregistrée. Je la rangerai plus tard, l\'IA ne répond pas.'); }
  return {
    montrer, surRangee, surProf, seTaire, panne, bilan,
    basculer, get active() { return Boolean(etat.active); }, get micro() { return micro; },
    finDemandee({ seule } = {}) { montrer({ ...etat, active: false }); const t = seule ? '30 minutes sans rien entendre : je ferme la session.' : 'Fin de session. Je prépare ton bilan.'; dire(t, null, 15000); parler(t); fermerMicro(); },
  };
}
