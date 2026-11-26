// Spec page: switch between the readable spec and the agent handoff, and between sections.
(function () {
  var modes = document.querySelectorAll('[data-mode]');
  var lists = document.querySelectorAll('[data-tabs]');
  var tabs = document.querySelectorAll('[role="tab"]');

  function show() {
    tabs.forEach(function (tab) {
      var visible = !tab.parentNode.hidden && tab.getAttribute('aria-selected') === 'true';
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !visible;
    });
  }

  modes.forEach(function (button) {
    button.addEventListener('click', function () {
      modes.forEach(function (other) { other.setAttribute('aria-pressed', other === button); });
      lists.forEach(function (list) { list.hidden = list.dataset.tabs !== button.dataset.mode; });
      show();
    });
  });
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tab.parentNode.querySelectorAll('[role="tab"]').forEach(function (other) { other.setAttribute('aria-selected', other === tab); });
      show();
    });
  });
})();
