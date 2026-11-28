(function (global) {
  'use strict';

  const tag = (name, body) => '<p:' + name + '>' + body + '</p:' + name + '>';
  const target = id => '<p:tgtEl><p:spTgt spid="' + id + '"/></p:tgtEl>';
  const condition = (delay = 0, shape) => shape === undefined
    ? '<p:cond delay="' + delay + '"/>'
    : '<p:cond evt="onClick" delay="' + delay + '">' + target(shape) + '</p:cond>';

  function timeline() {
    let count = 1;
    const sequences = [];
    function node(body, attributes) {
      return '<p:cTn id="' + ++count + '"' + Object.entries(attributes).map(([key, value]) =>
        ' ' + key + '="' + value + '"').join('') + '>' + (body ?? '') + '</p:cTn>';
    }
    function visibility(shape, show) {
      const change = node(tag('stCondLst', condition()), { dur: 1, fill: 'hold' }) + target(shape) +
        tag('attrNameLst', tag('attrName', 'style.visibility'));
      return tag('set', tag('cBhvr', change) + tag('to', '<p:strVal val="' + (show ? 'visible' : 'hidden') + '"/>'));
    }
    function effect([shape, action, delay = 0], first) {
      let children = visibility(shape, action !== 'hide');
      if (action === 'fade') {
        children += '<p:animEffect transition="in" filter="fade">' +
          tag('cBhvr', node('', { dur: 180 }) + target(shape)) + '</p:animEffect>';
      }
      if (action === 'shake') {
        const position = node('', { dur: 350, fill: 'hold' }) + target(shape) +
          tag('attrNameLst', tag('attrName', 'ppt_x') + tag('attrName', 'ppt_y'));
        children += '<p:animMotion origin="layout" path="M 0 0 L -0.0035 0 L 0.0035 0 L -0.0021 0 L 0 0 E"' +
          ' pathEditMode="relative" ptsTypes="AAAAA">' + tag('cBhvr', position) + '</p:animMotion>';
      }
      return tag('par', node(tag('stCondLst', condition(delay)) + tag('childTnLst', children), {
        presetID: action === 'fade' ? 10 : 1, presetClass: action === 'hide' ? 'exit' : 'entr',
        presetSubtype: 0, fill: 'hold', nodeType: first ? 'clickEffect' : 'withEffect',
      }));
    }
    return {
      click(shape, changes) {
        const entries = changes.map((change, index) => effect(change, index === 0)).join('');
        const group = node(tag('stCondLst', condition()) + tag('childTnLst', entries), { fill: 'hold' });
        const start = node(tag('stCondLst', condition()) + tag('childTnLst', tag('par', group)), { fill: 'hold' });
        const trigger = node(tag('stCondLst', condition(0, shape)) +
          '<p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync>' + tag('childTnLst', tag('par', start)), {
          restart: 'whenNotActive', fill: 'hold', evtFilter: 'cancelBubble', nodeType: 'interactiveSeq',
        });
        sequences.push('<p:seq concurrent="1" nextAc="seek">' + trigger +
          tag('nextCondLst', condition(0, shape)) + '</p:seq>');
      },
      xml() {
        const root = '<p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">' +
          tag('childTnLst', sequences.join('')) + '</p:cTn>';
        return tag('timing', tag('tnLst', tag('par', root)));
      },
    };
  }

  function draw(slide, page, drawing) {
    const game = slide.game;
    const tiles = game.boards.map(({ cells }) => cells.map(cell => ({ ...cell, objects: {} })));
    for (const phase of ['done', 'wrong', 'current']) {
      for (const [side, cells] of tiles.entries()) {
        for (const cell of cells) {
          if (cell[phase]) cell.objects[phase] = drawing.image({ ...cell[phase],
            label: '玩家 ' + (side + 1) + ' · 数字 ' + cell.number });
        }
      }
    }
    const labels = game.boards.map((board, side) => Array.from({ length: board.cells.length + 1 }, (_, index) => {
      const name = '玩家 ' + (side + 1);
      return [
        drawing.text(board.target, index < board.cells.length ? index + 1 : '完成', name + ' 当前目标'),
        drawing.text(board.count, index, name + ' 进度'),
      ];
    }));
    for (const [action, name] of [['wrongHit', '误点'], ['rightHit', '点选']]) {
      for (const [side, cells] of tiles.entries()) {
        for (const cell of cells) cell.objects[action] = drawing.box(
          cell, '玩家 ' + (side + 1) + ' · ' + name + ' ' + cell.number, 'FFFFFF', 1);
      }
    }
    const controls = slide.hits.filter(hit => ['restart', 'shuffle'].includes(hit.action)).map(drawing.link);
    const endActions = slide.hits.filter(hit => ['replay', 'continue'].includes(hit.action));
    const shade = drawing.box(page, '结算遮罩', '16324F', 28000);
    const winners = game.results.map((result, side) => ({
      panel: drawing.image({ ...result, label: '玩家 ' + (side + 1) + ' 获胜' }),
      buttons: endActions.map(drawing.link),
    }));
    const exit = [
      ...tiles.flatMap(cells => cells.flatMap(({ objects }) => [objects.rightHit, objects.wrongHit])),
      ...controls,
    ];
    const effects = timeline();
    const finals = [];
    for (const [side, cells] of tiles.entries()) {
      for (const [index, cell] of cells.entries()) {
        const { done, wrong, current, wrongHit, rightHit } = cell.objects;
        effects.click(wrongHit, [[wrong, 'shake'], [wrong, 'hide', 370]]);
        const changes = [
          [done, 'fade'], [rightHit, 'hide'], [wrongHit, 'hide'],
          ...labels[side][index].map(id => [id, 'hide']),
          ...labels[side][index + 1].map(id => [id, 'show']),
        ];
        if (current) changes.push([current, 'hide']);
        if (index + 1 < cells.length) {
          const next = cells[index + 1].objects;
          changes.push([next.rightHit, 'show']);
          if (next.current) changes.push([next.current, 'show']);
          effects.click(rightHit, changes);
        } else {
          changes.push(...exit.filter(id => id !== rightHit && id !== wrongHit).map(id => [id, 'hide']));
          changes.push([shade, 'show', 125], [winners[side].panel, 'fade', 125],
            ...winners[side].buttons.map(id => [id, 'show', 125]));
          finals.push({ shape: rightHit, changes });
        }
      }
    }
    // Both boards' entrance effects must precede the global exit effects in the timing tree.
    for (const { shape, changes } of finals) effects.click(shape, changes);
    return effects.xml();
  }

  global.SchultePptx = { draw };
})(globalThis);
