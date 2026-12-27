// « Hermès hacking » ouvre l'écoute, « Hermès hacking stop » la coupe. Une note est confirmée, une question reçoit la réponse du prof.
const $ = (s) => document.querySelector(s);

function voixFrancaise() {
  const v = speechSynthesis.getVoices().filter((x) => x.lang === 'fr-FR');
  return v.find((x) => /vivienne|denise/i.test(x.name)) ?? v[0] ?? speechSynthesis.getVoices().find((x) => x.lang.startsWith('fr')) ?? null;
}
speechSynthesis.getVoices(); // Edge les charge à la première demande
const garder = { lire: () => { try { return localStorage.getItem('glandee.veille') !== 'non'; } catch { return true; } }, ecrire: (v) => { try { localStorage.setItem('glandee.veille', v ? 'oui' : 'non'); } catch { /* tant pis */ } } };

export function creerSession({ appel, dire, elt, aller }) {
  let micro = null, etat = { active: false }, minuteur = null, muet = 0, tuParles = false, depuis = 0, voix = 0, veille = garder.lire(), panneDite = null;
  const bouton = $('#session'), detail = $('#session-etat');
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

  // ---------- Sa voix ----------
  // Une phrase à la fois, jamais par-dessus toi. Plusieurs « c'est noté » en attente n'en font qu'un.
  // Pendant qu'elle parle, le micro reste ouvert : si tu enchaînes, rien n'est perdu. Son écho est retiré du texte ensuite.
  const aDire = [], dites = []; let parleur = null;
  // Les options se disent, elles ne se lisent pas : « -sV » devient « tiret s V ».
  const oral = (t) => t.replace(/(^|\s)--?(?=[a-z])([a-z]{1,3}\b)/gi, (_, a, o) => `${a}tiret ${[...o].join(' ')}`).replace(/(^|\s)--(?=[a-z])/gi, '$1tiret tiret ');
  function parler(texte, { court = false, prof = false } = {}) {
    if (court && aDire.some((d) => d.court)) return;
    aDire.push({ texte: texte.slice(0, 600), court, prof }); parleur ??= direTout().finally(() => { parleur = null; });
  }
  async function direTout() {
    while (aDire.length) {
      for (let i = 0; i < 60 && tuParles; i++) await pause(150);
      const d = aDire.shift(), v = voixFrancaise(); if (!v) continue;
      const dite = { texte: d.texte, de: performance.now(), a: Infinity }; dites.push(dite); if (dites.length > 20) dites.shift(); voix = dite.de; enCours = d;
      await new Promise((ok) => {
        const p = new SpeechSynthesisUtterance(oral(d.texte)); p.voice = v; p.lang = v.lang; p.rate = 1.15; p.onend = ok; p.onerror = (e) => { if (!/interrupted|canceled/.test(e.error)) window.glandeeErreurVoix = e.error; ok(); }; setTimeout(ok, 25000);
        window.glandeeVoix = [...(window.glandeeVoix ?? []), d.texte]; speechSynthesis.speak(p);
      });
      dite.a = performance.now() + 600; enCours = null; await pause(150);
      // Sans casque, le micro a suivi sa voix : on ferme ce morceau pour que ta réponse ne soit pas collée dedans.
      if (!aDire.length && tuParles && depuis > voix && depuis - voix < 1000) micro?.noeud.port.postMessage({ couper: true });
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
  const raconter = (e) => dire(e.name === 'NotAllowedError' ? "Edge n'a pas le droit d'utiliser le micro. Autorise-le, puis clique sur « Hermès hacking »." : e.name === 'NotFoundError' ? 'Aucun micro trouvé.' : e.message, null, 12000);

  // Une phrase ne se perd pas si le serveur tousse : on réessaie, dans l'ordre. Hors session, elle ne sert qu'à chercher « Hermès hacking ».
  let file = Promise.resolve();
  const poster = (ou, pcm, echo = '') => fetch(ou, { method: 'POST', headers: { 'Content-Type': 'audio/pcm', 'X-Glandee': '1', ...(echo ? { 'X-Echo': encodeURIComponent(echo) } : {}) }, body: pcm });
  function envoyer(pcm, echo) {
    file = file.then(async () => {
      for (let i = 0; i < 40 && etat.active; i++) {
        try { const r = await poster('/api/session/son', pcm, echo); if (r.ok || (r.status < 500 && r.status !== 409)) return; if (r.status === 409) { etat = { active: false }; break; } } catch { /* serveur injoignable */ }
        if (i === 2) dire('Le serveur local ne répond pas. Je garde tes phrases et je réessaie.', null, 20000);
        await pause(1500);
      }
      if (etat.active || !veille) return;
      try {
        const r = await (await poster('/api/veille/son', pcm, echo)).json(); if (!r.reveil) return;
        etat = { ...etat, active: true }; parler('Début de question.');
      } catch { /* en veille, une phrase perdue n'a pas d'importance */ }
    });
  }

  // ---------- Veille et session ----------
  async function veiller(oui, { discret = false } = {}) {
    veille = oui; garder.ecrire(oui);
    if (!oui) { if (!etat.active) fermerMicro(); return montrer(etat); }
    try { await ouvrirMicro(); montrer(etat); const r = await poster('/api/veille/son', new ArrayBuffer(0)); if (!r.ok) throw new Error((await r.json()).erreur); if (!discret) dire('Dis « Hermès hacking » pour commencer. Avant ça, rien n\'est enregistré.'); } catch (e) { fermerMicro(); montrer(etat); raconter(e); }
  }
  async function demarrer() {
    bouton.disabled = true;
    try { await ouvrirMicro(); montrer(await appel('/api/session/debut', {})); dire(`Je t'écoute (${micro.nom}). Dis « Hermès hacking stop » pour que j'arrête d'écouter, « fin de session » pour le bilan.`); } catch (e) { raconter(e); } finally { bouton.disabled = false; }
  }
  async function arreter() {
    if (micro) await new Promise((ok) => { micro.surFini = ok; micro.noeud.port.postMessage({ finir: true }); setTimeout(ok, 500); });
    await file; try { montrer(await appel('/api/session/fin', {})); } catch (e) { dire(e.message); }
    if (!veille) fermerMicro();
  }

  function montrer(e) {
    etat = e; clearInterval(minuteur);
    document.body.classList.toggle('en-session', Boolean(e.active)); document.body.classList.toggle('en-veille', !e.active && veille && Boolean(micro));
    bouton.textContent = e.active ? 'Fin de session' : e.pause ? 'Bilan' : 'Session'; bouton.setAttribute('aria-pressed', String(Boolean(e.active)));
    detail.setAttribute('aria-pressed', String(!e.active && veille && Boolean(micro)));
    const ecrire = () => {
      const m = Math.floor((Date.now() - Date.parse(e.debut)) / 60000);
      $('#session-texte').textContent = e.active ? (!micro ? 'Micro coupé, clique pour reprendre' : `${m || 0} min · ${e.notes ?? 0} note${e.notes > 1 ? 's' : ''}${e.questions ? ` · ${e.questions} question${e.questions > 1 ? 's' : ''}` : ''}${e.reflechit ? ' · je réfléchis' : e.attente ? ` · ${e.attente} à écouter` : ''}`) : veille && micro ? 'Dis « Hermès hacking »' : '« Hermès hacking » coupé';
    };
    ecrire(); if (e.active) minuteur = setInterval(ecrire, 15000);
    detail.classList.toggle('souci', Boolean(e.active && (e.erreur || !micro)));
    detail.title = e.active ? e.erreur || (micro ? `Micro : ${micro.nom}${e.entendu ? `\nDernière phrase : ${e.entendu}` : ''}` : '') : veille && micro ? `Micro : ${micro.nom}\nJe cherche seulement les mots « Hermès hacking ». Rien n'est enregistré ni envoyé avant.\nClique pour couper le micro.` : 'Clique pour que je réagisse aux mots « Hermès hacking ».';
  }
  bouton.onclick = () => (etat.active || etat.pause ? arreter() : demarrer());
  detail.onclick = () => { if (etat.active) { if (!micro) demarrer(); } else veiller(!(veille && micro)); };

  // ---------- Bilan ----------
  function bilan(b) {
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
    appele() { parler('Début de question.'); },
    stoppe() { etat = { ...etat, active: false, pause: true }; montrer(etat); parler('Fin de demande.'); if (!veille) fermerMicro(); }, get active() { return Boolean(etat.active); }, get micro() { return micro; },
    lancer() { if (veille) veiller(true, { discret: true }); else montrer(etat); },
    finDemandee({ seule, pause: coupee } = {}) { etat = { ...etat, active: false }; const t = seule ? '30 minutes sans rien entendre : je ferme la session.' : 'Fin de session. Je prépare ton bilan.'; dire(t, null, 15000); if (!coupee) parler(t); if (!veille) fermerMicro(); },
  };
}
