// Tiny runtime for the exported design pages.
// Renders a <template> that uses {{ holes }}, <sc-if>, <sc-for> and on* event holes,
// against the page's Component.renderVals(). Picks the phone or desktop template by width.
(function () {
  'use strict';
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  var ONLY_HOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;

  function lookup(expr, scope) {
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    var parts = expr.split('.');
    var v = scope;
    for (var i = 0; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }
  function value(raw, scope) {
    var m = ONLY_HOLE.exec(raw || '');
    return m ? lookup(m[1], scope) : raw;
  }
  function interp(str, scope) {
    return str.replace(HOLE, function (_, e) {
      var v = lookup(e, scope);
      return v == null ? '' : String(v);
    });
  }

  function renderNodes(nodes, scope, out) {
    for (var i = 0; i < nodes.length; i++) renderNode(nodes[i], scope, out);
  }

  function renderNode(node, scope, out) {
    if (node.nodeType === 3) { out.appendChild(document.createTextNode(interp(node.nodeValue, scope))); return; }
    if (node.nodeType !== 1) return;
    var tag = node.localName;
    if (tag === 'sc-if') {
      if (value(node.getAttribute('value'), scope)) renderNodes(node.childNodes, scope, out);
      return;
    }
    if (tag === 'sc-for') {
      var list = value(node.getAttribute('list'), scope) || [];
      var as = node.getAttribute('as') || 'item';
      for (var j = 0; j < list.length; j++) {
        var child = Object.create(scope);
        child[as] = list[j];
        renderNodes(node.childNodes, child, out);
      }
      return;
    }
    var el = node.namespaceURI === 'http://www.w3.org/2000/svg'
      ? document.createElementNS(node.namespaceURI, tag)
      : document.createElement(tag);
    for (var k = 0; k < node.attributes.length; k++) {
      var a = node.attributes[k];
      var name = a.name;
      if (name.indexOf('hint-') === 0) continue;
      if (name.length > 2 && name.indexOf('on') === 0) {
        var fn = value(a.value, scope);
        if (typeof fn === 'function') el.addEventListener(name.slice(2), fn);
        continue;
      }
      el.setAttribute(name, interp(a.value, scope));
    }
    var kids = node.localName === 'template' ? node.content.childNodes : node.childNodes;
    renderNodes(kids, scope, el);
    out.appendChild(el);
  }

  function DCLogic() { this.state = {}; this.props = {}; }
  DCLogic.prototype.setState = function (patch) {
    this.state = Object.assign({}, this.state, patch);
    if (this._render) this._render();
  };
  // Posts a form as JSON. On success sets state[key] = true; on failure keeps the form.
  DCLogic.prototype.submitForm = function (e, endpoint, key) {
    var form = e && e.target;
    if (!form || form.dataset.busy) return;
    form.dataset.busy = '1';
    var btn = form.querySelector('button[type=submit]');
    var label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    var data = {};
    new FormData(form).forEach(function (v, k) { data[k] = v; });
    data.page = location.pathname;
    var self = this;
    fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); })
      .then(function () { var p = {}; p[key] = true; self.setState(p); })
      .catch(function () {
        delete form.dataset.busy;
        if (btn) { btn.disabled = false; btn.textContent = label; }
        alert('Sorry, that did not send. Please try again in a moment.');
      });
  };
  window.DCLogic = DCLogic;

  window.mountDC = function (Component) {
    var app = document.getElementById('app');
    var desk = document.getElementById('tpl-desktop');
    var phone = document.getElementById('tpl-phone') || desk;
    var mq = window.matchMedia('(max-width: 760px)');
    var comp = new Component();
    comp.state = comp.state || {};
    comp._render = function () {
      var tpl = mq.matches ? phone : desk;
      var frag = document.createDocumentFragment();
      renderNodes(tpl.content.childNodes, comp.renderVals(), frag);
      // keep focus position roughly stable across re-renders
      var active = document.activeElement;
      var activeId = active && active.id;
      app.replaceChildren(frag);
      if (activeId) { var n = document.getElementById(activeId); if (n) n.focus({ preventScroll: true }); }
    };
    comp._render();
    if (mq.addEventListener) mq.addEventListener('change', comp._render);
    if (location.hash) {
      var t = document.getElementById(location.hash.slice(1));
      if (t) t.scrollIntoView();
    }
  };
})();
