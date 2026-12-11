const menuToggle = document.querySelector('.menu-toggle');
const menu = document.getElementById(menuToggle.getAttribute('aria-controls'));
const compactMenu = matchMedia('(max-width: 1080px)');

function setMenu(open) {
  menuToggle.setAttribute('aria-expanded', String(open));
  menu.hidden = compactMenu.matches && !open;
}

menuToggle.addEventListener('click', () => setMenu(menu.hidden));
menu.addEventListener('click', (event) => {
  if (compactMenu.matches && event.target.closest('a')) setMenu(false);
});
document.addEventListener('click', (event) => {
  if (compactMenu.matches && !menu.hidden && !menuToggle.parentElement.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && compactMenu.matches && !menu.hidden) {
    setMenu(false);
    menuToggle.focus();
  }
});
compactMenu.addEventListener('change', () => setMenu(false));
setMenu(false);
