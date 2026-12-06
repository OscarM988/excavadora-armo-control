// La navegación local sigue disponible incluso sin conexión con la API.
for (const button of document.querySelectorAll('nav [aria-controls]')) {
  button.addEventListener('click', () => {
    const controlVisible=button.getAttribute('aria-controls')==='direccion';
    const slot=document.getElementById(controlVisible?'stopCenter':'stopSlot');
    slot.append(document.getElementById('stop'));
    for (const item of document.querySelectorAll('nav [aria-controls]')) {
      const selected = item === button;
      item.setAttribute('aria-pressed', String(selected));
      document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    }
  });
}
