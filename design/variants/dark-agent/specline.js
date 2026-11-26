// Behaviour for the design mockups: details drawer and section tabs.
(function () {
  var drawer = document.querySelector('.sl-drawer');
  document.querySelectorAll('[data-sl-drawer]').forEach(function (el) {
    el.addEventListener('click', function () { drawer.classList.toggle('open'); });
  });

  var tabs = document.querySelectorAll('.tabs-bar button');
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tabs.forEach(function (other) {
        var selected = other === tab;
        other.setAttribute('aria-selected', selected);
        document.getElementById(other.getAttribute('aria-controls')).hidden = !selected;
      });
    });
  });
})();
