// Wireframe behaviour only: tab switching and simple show/hide toggles.
document.querySelectorAll('.tabs').forEach(function (tabs) {
  var buttons = tabs.querySelectorAll('.tabbar button');
  var panels = tabs.querySelectorAll('.panel');
  buttons.forEach(function (button, index) {
    button.addEventListener('click', function () {
      buttons.forEach(function (b) { b.classList.remove('on'); });
      panels.forEach(function (p) { p.classList.remove('on'); });
      button.classList.add('on');
      panels[index].classList.add('on');
    });
  });
});

document.querySelectorAll('[data-toggle]').forEach(function (input) {
  input.addEventListener('change', function () {
    document.querySelectorAll(input.dataset.toggle).forEach(function (el) {
      el.style.display = input.checked ? '' : 'none';
    });
  });
});
