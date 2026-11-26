// Sample workspace shared by the dashboard and the spec list. `m` is minutes since the last change.
window.specs = (function () {
  var tree = { t: 'Frontyr', d: 'What the product is and who it is for.', s: 'approved', o: 'Ilse Brandt', when: '3 weeks ago', m: 30240, kids: [
    { t: 'Accounts', d: 'Balances and activity for every account a company holds.', s: 'approved', o: 'Tomás Reyes', when: '2 weeks ago', m: 20160, kids: [
      { t: 'Linked accounts', d: 'See accounts held at other banks next to Frontyr accounts.', s: 'progress', o: 'Tomás Reyes', live: 'Agent writing Behaviour', m: 2 },
      { t: 'Account statements', d: 'Monthly statements as PDF and CSV.', s: 'draft', o: 'Noor Haddad', when: '4 days ago, via agent', m: 5760 },
      { t: 'Account nicknames', d: 'Give an account a name the whole company sees.', s: 'approved', o: 'Tomás Reyes', when: 'Last month', m: 43200 }
    ] },
    { t: 'Transfers', d: 'Send money between own accounts and to other people.', s: 'review', o: 'Ilse Brandt', when: '2 hours ago, via agent', m: 120, mine: true, kids: [
      { t: 'Scheduled transfers', d: 'Set a transfer to go out on a future date, once or repeating.', s: 'progress', o: 'Ilse Brandt', live: 'Agent drawing Flows', m: 6 },
      { t: 'Transfer approvals', d: 'A second person approves transfers above a limit. Revision 5 is proposed.', s: 'approved', o: 'Ilse Brandt', when: 'Yesterday, via agent', m: 1440 },
      { t: 'International transfers', d: 'Send money abroad in another currency.', s: 'draft', o: 'Ilse Brandt', live: 'Agent writing Overview', m: 1 },
      { t: 'Saved recipients', d: 'Keep the people and companies you pay often.', s: 'approved', o: 'Tomás Reyes', when: 'Last month', m: 43300 }
    ] },
    { t: 'Cards', d: 'Company cards for the people who spend.', s: 'progress', o: 'Noor Haddad', when: '3 days ago', m: 4320, kids: [
      { t: 'Card limits', d: 'Daily and monthly limits per card.', s: 'progress', o: 'Noor Haddad', live: 'Agent answering questions', m: 11 },
      { t: 'Freeze a card', d: 'Stop a card at once, and start it again later.', s: 'review', o: 'Noor Haddad', when: 'Yesterday', m: 1500 },
      { t: 'Virtual cards', d: 'A card number for online payments, with no plastic.', s: 'draft', o: 'Noor Haddad', when: 'Last week, via agent', m: 10080 }
    ] },
    { t: 'User management', d: 'Invite people to a company and control what they can do.', s: 'approved', o: 'Noor Haddad', when: 'Last month', m: 43400, kids: [
      { t: 'Roles and permissions', d: 'Named roles that group what a person may see and do.', s: 'draft', o: 'Noor Haddad', when: 'Last week, via agent', m: 10100 },
      { t: 'Invitations', d: 'Invite a colleague by email.', s: 'approved', o: 'Noor Haddad', when: 'Last month', m: 43500 }
    ] },
    { t: 'How finance teams approve payments', research: true, d: 'Twelve interviews with finance leads at small and mid-sized companies.', s: 'approved', o: 'Noor Haddad', when: 'Last month', m: 43600 },
    { t: 'Card controls in other banking apps', research: true, d: 'What six competitors let a company do with its cards.', s: 'progress', o: 'Noor Haddad', when: '2 days ago, via agent', m: 2880 }
  ] };

  var labels = { review: 'In review', progress: 'In progress', draft: 'Draft', approved: 'Approved' };
  var all = [];
  (function walk(doc, path) {
    doc.path = path.join(' / ');
    all.push(doc);
    (doc.kids || []).forEach(function (kid) { walk(kid, path.concat(doc.t)); });
  })(tree, []);

  function badge(doc) { return '<span class="st" data-s="' + doc.s + '">' + labels[doc.s] + '</span>'; }
  function changed(doc) { return doc.live ? '<span class="live">' + doc.live + '</span>' : doc.when; }
  // A row that stands alone: shows where the document sits in the tree.
  function flatRow(doc) {
    return '<li><div class="row"><span class="name"><a href="spec.html">' + doc.t + '</a>' + (doc.research ? '<span class="kind">Research</span>' : '')
      + '<small>' + (doc.path || 'Top of the tree') + '</small></span><span>' + badge(doc) + '</span>'
      + '<span class="cell">' + doc.o + '</span><span class="cell">' + changed(doc) + '</span></div></li>';
  }
  return { tree: tree, all: all, labels: labels, badge: badge, changed: changed, flatRow: flatRow };
})();
