// Lance l'app et dit clairement ce qui ne va pas si elle ne démarre pas.
import('./app.js').then((m) => m.demarrer()).catch((e) => {
  console.error(e);
  const p = document.querySelector('#attente');
  p.textContent = `Glandée n'a pas pu démarrer : ${e.message}`; p.hidden = false;
});
