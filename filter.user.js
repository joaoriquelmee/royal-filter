// ==UserScript==
// @name         Royal Filter
// @namespace    http://tampermonkey.net/
// @version      1.6.0
// @description  Filtros, relatório de presença e exportação avançada de turmas - Royal Tênis Clube
// @author       Riquelme
// @match        https://letzplay.me/places/royal/schedules/by_day/*/*
// @match        https://letzplay.me/places/royal/schedules/by_day/*
// @updateURL    https://raw.githubusercontent.com/joaoriquelmee/royal-filter/main/filter.user.js
// @downloadURL  https://raw.githubusercontent.com/joaoriquelmee/royal-filter/main/filter.user.js
// @grant        none
// ==/UserScript==

(function () {

  const LIMITE_FIXOS = 4;
  let estadoOriginal = [];
  let painelMontado = false;
  let dadosRelatorio = {};
  let turnoRelatorioAtual = null;

  function salvarEstadoOriginal() {
    estadoOriginal = [];

    document.querySelectorAll('.schedule-event').forEach(ev => {
      estadoOriginal.push({ el: ev, display: ev.style.display });
    });
  }

  function restaurarTudo() {
    estadoOriginal.forEach(({ el, display }) => {
      el.style.display = display;

      const badge = el.querySelector('.badge-vagas-letz');
      if (badge) badge.remove();
    });

    resetarRelatorio();
  }

  function resetarRelatorio() {
    const textarea = document.getElementById('rf-relatorio-texto');
    const btnCopiar = document.getElementById('rf-btn-copiar');
    const editor = document.getElementById('rf-relatorio-editor');

    if (textarea) {
      textarea.value = '';
      textarea.style.display = 'none';
    }

    if (btnCopiar) {
      btnCopiar.textContent = '📋 Copiar texto';
      btnCopiar.style.display = 'none';
    }

    if (editor) {
      editor.innerHTML = '';
      editor.style.display = 'none';
    }

    dadosRelatorio = {};
    turnoRelatorioAtual = null;
  }

  function ehAula(evento) {
    const conteudo = evento.querySelector('.schedule-event-content');
    if (!conteudo) return false;
    if (!conteudo.querySelector('.fa-graduation-cap')) return false;

    const classesBloqueadas = [
      'schedule-red',
      'schedule-purple',
      'schedule-cluborlocation',
      'schedule-dark-red'
    ];

    for (const cls of classesBloqueadas) {
      if (conteudo.classList.contains(cls)) return false;
    }

    return true;
  }

  function getLimiteKids(evento) {
    const titulo = getTituloTurma(evento);

    if (titulo.includes('vermelha')) return 8;
    if (titulo.includes('laranja')) return 6;
    if (titulo.includes('verde')) return 6;
    if (titulo.includes('amarela')) return 4;

    return 8;
  }

  function contarAlunos(conteudo) {
    const labels = conteudo.querySelectorAll(
      'span.schedule-event-content-many-people small span.label, span small span.label'
    );

    const tipos = [];
    labels.forEach(l => tipos.push(l.textContent.trim()));

    const totalSistema = parseInt(
      (conteudo.querySelector('small.label.label-default.pull-right') || {}).textContent || '0'
    );

    const naoFixos = tipos.filter(t => ['R', 'A', 'T'].includes(t)).length;
    const faltantes = tipos.filter(t => ['F', 'FR'].includes(t)).length;
    const totalFixos = totalSistema - naoFixos;
    const vagasFixas = Math.max(0, LIMITE_FIXOS - totalFixos);
    const vagasDia = Math.max(0, vagasFixas + faltantes);
    const temExperimental = tipos.includes('T');

    return { vagasFixas, vagasDia, faltantes, temExperimental };
  }

  function contarAlunosKids(conteudo, limiteKids) {
    const labels = conteudo.querySelectorAll(
      'span.schedule-event-content-many-people small span.label, span small span.label'
    );

    const tipos = [];
    labels.forEach(l => tipos.push(l.textContent.trim()));

    const totalSistema = parseInt(
      (conteudo.querySelector('small.label.label-default.pull-right') || {}).textContent || '0'
    );

    const naoFixos = tipos.filter(t => ['R', 'A', 'T'].includes(t)).length;
    const faltantes = tipos.filter(t => ['F', 'FR'].includes(t)).length;
    const totalFixos = totalSistema - naoFixos;
    const vagasFixas = Math.max(0, limiteKids - totalFixos);
    const vagasDia = Math.max(0, vagasFixas + faltantes);

    return { vagasFixas, vagasDia };
  }

  // Captura o nome do professor sem confundir a marcação "R" de reposição.
  function getProfessor(evento) {
    const conteudo = evento.querySelector('.schedule-event-content');
    if (!conteudo) return null;

    const elemento = Array.from(conteudo.querySelectorAll('strong'))
      .find(el => !el.closest('.label'));

    if (!elemento) return null;

    const nome = elemento.textContent.replace(/\s+/g, ' ').trim();
    return nome || null;
  }

  const QUADRAS_COBERTAS = ['9495', '9496', '15112'];
  const QUADRAS_DESCOBERTAS = ['9497', '15113'];
  const QUADRAS_TENIS = [...QUADRAS_COBERTAS, ...QUADRAS_DESCOBERTAS];

  function getCourtId(evento) {
    const link = evento.querySelector('a[href*="court_id="]');
    if (!link) return null;

    const match = link.getAttribute('href').match(/court_id=(\d+)/);
    return match ? match[1] : null;
  }

  function ehQuadraTenis(evento) {
    return QUADRAS_TENIS.includes(getCourtId(evento));
  }

  function getTipoQuadra(evento) {
    const courtId = getCourtId(evento);
    if (!courtId) return null;

    if (QUADRAS_COBERTAS.includes(courtId)) return 'coberta';
    if (QUADRAS_DESCOBERTAS.includes(courtId)) return 'descoberta';

    return null;
  }

  function ehBeneficio(evento) {
    const conteudo = evento.querySelector('.schedule-event-content');
    if (!conteudo) return false;

    return conteudo.classList.contains('schedule-purple');
  }

  function getPrimeiroNome(nomeCompleto) {
    if (!nomeCompleto) return null;

    const primeiro = nomeCompleto.split(' ')[0];
    const apelidos = {
      'Vitorino': 'Birinha',
      'João': 'JP'
    };

    return apelidos[primeiro] || primeiro;
  }

  function abreviarProfessorExportacao(nomeCompleto) {
    if (!nomeCompleto) return '';
    const partes = String(nomeCompleto).trim().split(/\s+/);
    const primeiro = partes[0] || '';
    if (normalizarTexto(primeiro) === 'joao') return 'JP';
    if (normalizarTexto(primeiro) === 'vitorino') return 'Birinha';
    return primeiro;
  }

  function marginTopParaHora(marginTopPx) {
    const px = parseInt(marginTopPx);
    if (isNaN(px)) return null;

    const horasApos5 = (px - 98) / 96;
    if (horasApos5 % 1 !== 0) return null;

    return 5 + horasApos5;
  }

  function getDataFormatada() {
    const match = window.location.pathname.match(/by_day\/(\d{4})-(\d{2})-(\d{2})/);

    if (match) return `${match[3]}/${match[2]}`;

    return '';
  }

  // ─── Relatório de presença ─────────────────────────────────────

  function coletarDadosRelatorio(turno) {
    const horaInicio = turno === 'manha' ? 6 : 14;
    const horaFim = turno === 'manha' ? 13 : 23;
    const mapaHoras = {};

    for (let h = horaInicio; h <= horaFim; h++) {
      mapaHoras[h] = [];
    }

    document.querySelectorAll('.schedule-event').forEach(evento => {
      // Considera somente aulas nas quadras de Tênis.
      if (!ehAula(evento) || !ehQuadraTenis(evento)) return;

      const hora = marginTopParaHora(evento.style.marginTop);

      if (hora === null || hora < horaInicio || hora > horaFim) return;

      const primeiroNome = getPrimeiroNome(getProfessor(evento));

      if (!primeiroNome) return;

      if (!mapaHoras[hora].includes(primeiroNome)) {
        mapaHoras[hora].push(primeiroNome);
      }
    });

    dadosRelatorio = {};

    Object.entries(mapaHoras).forEach(([hora, professores]) => {
      dadosRelatorio[hora] = professores.map(nome => ({
        nomeOriginal: nome,
        status: '',
        motivo: '',
        substituto: ''
      }));
    });

    return { horaInicio, horaFim };
  }

  function escaparHTML(texto) {
    return String(texto).replace(/[&<>"']/g, caractere => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    })[caractere]);
  }

  function gerarTextoRelatorio() {
    const data = getDataFormatada();
    const turnoLabel = turnoRelatorioAtual === 'manha' ? 'Manhã' : 'Tarde';
    const simbolos = '✅❌🔁';

    let texto =
      `RELATÓRIO DE PRESENÇA DOS PROFESSORES 📊\n` +
      `Dia: ${data}\n\n` +
      `Turno ${turnoLabel}:  ${simbolos}`;

    Object.keys(dadosRelatorio)
      .sort((a, b) => Number(a) - Number(b))
      .forEach(hora => {
        const professores = dadosRelatorio[hora];

        if (!professores || professores.length === 0) return;

        texto += `\n\n${hora}h`;

        professores.forEach(professor => {
          const nomeOriginal = professor.nomeOriginal.trim();
          let linha = nomeOriginal;

          if (professor.status === 'presente') {
            linha += ' ✅';
          }

          if (professor.status === 'ausente') {
            linha += ' ❌';

            if (professor.motivo.trim()) {
              linha += ` ${professor.motivo.trim()}`;
            }
          }

          if (professor.status === 'substituido') {
            linha += ' 🔁';

            if (professor.substituto.trim()) {
              linha += ` Aula dada por ${professor.substituto.trim()}`;
            }
          }

          texto += `\n${linha}`;
        });
      });

    return texto.trim();
  }

  function atualizarTextoRelatorio() {
    const textarea = document.getElementById('rf-relatorio-texto');

    if (!textarea) return;

    textarea.value = gerarTextoRelatorio();
  }

  function atualizarBotoesStatus(linha) {
    const status = linha.dataset.status;

    linha.querySelectorAll('.rf-status-btn').forEach(btn => {
      const ativo = btn.dataset.status === status;

      btn.style.opacity = ativo ? '1' : '0.45';
      btn.style.borderColor = ativo ? '#ffffff' : 'transparent';
      btn.style.transform = ativo ? 'scale(1.08)' : 'scale(1)';
      btn.style.boxShadow = ativo
        ? '0 0 0 1px rgba(255,255,255,0.45)'
        : 'none';
    });

    const motivo = linha.querySelector('.rf-motivo-input');
    const nomeOriginal = linha.querySelector('.rf-original-input');
    const substituto = linha.querySelector('.rf-substituto-input');

    motivo.style.display = status === 'ausente' ? 'block' : 'none';

    // Ao selecionar 🔁, permite editar o professor original e informar
    // quem substituiu esse professor naquela aula.
    nomeOriginal.style.display = status === 'substituido' ? 'block' : 'none';
    substituto.style.display = status === 'substituido' ? 'block' : 'none';

    if (status !== 'ausente') {
      motivo.value = '';
    }

    if (status !== 'substituido') {
      substituto.value = '';
    }
  }

  function criarEditorRelatorio() {
    const editor = document.getElementById('rf-relatorio-editor');
    const textarea = document.getElementById('rf-relatorio-texto');

    if (!editor || !textarea) return;

    editor.innerHTML = '';
    editor.style.display = 'block';

    Object.entries(dadosRelatorio).forEach(([hora, professores]) => {
      if (professores.length === 0) return;

      const grupo = document.createElement('div');

      grupo.style.cssText =
        'margin-bottom:12px;padding:8px;background:#26394b;border-radius:7px;';

      const titulo = document.createElement('div');
      titulo.textContent = `${hora}h`;

      titulo.style.cssText =
        'font-size:12px;font-weight:bold;color:#f39c12;margin-bottom:7px;';

      grupo.appendChild(titulo);

      professores.forEach((professor, indice) => {
        const linha = document.createElement('div');

        linha.className = 'rf-professor-linha';
        linha.dataset.hora = hora;
        linha.dataset.indice = indice;
        linha.dataset.status = '';

        linha.style.cssText =
          'display:flex;flex-wrap:wrap;align-items:center;gap:5px;' +
          'margin-bottom:8px;padding-bottom:7px;' +
          'border-bottom:1px solid rgba(255,255,255,0.08);';

        const nome = document.createElement('span');
        nome.className = 'rf-professor-nome';
        nome.textContent = professor.nomeOriginal;

        nome.style.cssText =
          'font-size:11px;font-weight:600;color:#ecf0f1;' +
          'min-width:65px;margin-right:auto;';

        linha.appendChild(nome);

        const opcoes = [
          {
            status: 'presente',
            emoji: '✅',
            titulo: 'Presente',
            cor: '#16834a'
          },
          {
            status: 'ausente',
            emoji: '❌',
            titulo: 'Ausente / Cancelada',
            cor: '#b33939'
          },
          {
            status: 'substituido',
            emoji: '🔁',
            titulo: 'Substituído',
            cor: '#2874a6'
          }
        ];

        opcoes.forEach(opcao => {
          const botao = document.createElement('button');

          botao.type = 'button';
          botao.className = 'rf-status-btn';
          botao.dataset.status = opcao.status;
          botao.textContent = opcao.emoji;
          botao.title = opcao.titulo;

          botao.style.cssText =
            `background:${opcao.cor};border:1px solid transparent;` +
            'border-radius:5px;padding:4px 6px;cursor:pointer;' +
            'font-size:13px;line-height:1.2;opacity:0.45;';

          linha.appendChild(botao);
        });

        // Campo para informar o motivo da ausência ou cancelamento.
        const inputMotivo = document.createElement('input');

        inputMotivo.type = 'text';
        inputMotivo.className = 'rf-motivo-input';
        inputMotivo.placeholder = 'Motivo da ausência/cancelamento';

        inputMotivo.style.cssText =
          'display:none;width:100%;box-sizing:border-box;margin-top:5px;' +
          'padding:6px;background:#0f1c29;color:#ecf0f1;' +
          'border:1px solid #b33939;border-radius:5px;font-size:11px;';

        // Campo para corrigir o nome do professor original da turma.
        const inputOriginal = document.createElement('input');

        inputOriginal.type = 'text';
        inputOriginal.className = 'rf-original-input';
        inputOriginal.value = professor.nomeOriginal;
        inputOriginal.placeholder = 'Nome do professor original';

        inputOriginal.style.cssText =
          'display:none;width:100%;box-sizing:border-box;margin-top:5px;' +
          'padding:6px;background:#0f1c29;color:#ecf0f1;' +
          'border:1px solid #2874a6;border-radius:5px;font-size:11px;';

        // Campo para informar o professor que efetivamente deu a aula.
        const inputSubstituto = document.createElement('input');

        inputSubstituto.type = 'text';
        inputSubstituto.className = 'rf-substituto-input';
        inputSubstituto.placeholder = 'Nome do professor substituto';

        inputSubstituto.style.cssText =
          'display:none;width:100%;box-sizing:border-box;margin-top:5px;' +
          'padding:6px;background:#0f1c29;color:#ecf0f1;' +
          'border:1px solid #2874a6;border-radius:5px;font-size:11px;';

        linha.appendChild(inputMotivo);
        linha.appendChild(inputOriginal);
        linha.appendChild(inputSubstituto);

        grupo.appendChild(linha);
      });

      editor.appendChild(grupo);
    });

    textarea.style.display = 'block';
    textarea.value = gerarTextoRelatorio();
  }

  function gerarRelatorio(turno) {
    turnoRelatorioAtual = turno;

    coletarDadosRelatorio(turno);
    criarEditorRelatorio();
  }

  function coletarProfessores() {
    const set = new Set();

    document.querySelectorAll('.schedule-event').forEach(ev => {
      if (!ehAula(ev) || !ehQuadraTenis(ev)) return;

      const prof = getProfessor(ev);
      if (prof) set.add(prof);
    });

    return Array.from(set).sort();
  }

  const CATEGORIAS_ADULTAS = [
    { id: 'zero', label: '6° Zero', cor: '#d5fca9', textoCor: '#1e2d3d' },
    { id: 'pratica', label: '6° Prática', cor: '#d5fca9', textoCor: '#1e2d3d' },
    { id: '5', label: '5°', cor: '#9cc96b', textoCor: '#1e2d3d' },
    { id: '4', label: '4°', cor: '#006400', textoCor: '#ffffff' },
    { id: '3', label: '3°', cor: '#a4eafc', textoCor: '#1e2d3d' },
    { id: '2', label: '2°', cor: '#720EED', textoCor: '#ffffff' },
    { id: '1', label: '1°', cor: '#690303', textoCor: '#ffffff' }
  ];

  const CATEGORIAS_KIDS = [
    { id: 'kids', label: 'Kids', cor: '#092FE8', textoCor: '#ffffff' },
    { id: 'vermelha', label: 'B. Vermelha', cor: '#E80C0C', textoCor: '#ffffff' },
    { id: 'laranja', label: 'B. Laranja', cor: '#F56C05', textoCor: '#ffffff' },
    { id: 'verde', label: 'B. Verde', cor: '#50F705', textoCor: '#1e2d3d' }
  ];

  function getTituloTurma(evento) {
    return (evento.getAttribute('data-original-title') || '').toLowerCase();
  }

  function getCategorias(evento) {
    const titulo = getTituloTurma(evento);
    const categorias = [];
    const ehKids = titulo.includes('kids') || titulo.includes('baby kids');

    if (ehKids) {
      categorias.push('kids');

      if (titulo.includes('vermelha')) categorias.push('vermelha');
      if (titulo.includes('laranja')) categorias.push('laranja');
      if (titulo.includes('verde')) categorias.push('verde');

      return categorias;
    }

    if (titulo.includes('6°') || titulo.includes('6º') || titulo.includes('estreante')) {
      categorias.push(titulo.includes('zero') ? 'zero' : 'pratica');
      return categorias;
    }

    const matchClasse = titulo.match(/([1-5])\s*[°º]/);

    if (matchClasse) {
      categorias.push(matchClasse[1]);
      return categorias;
    }

    return categorias;
  }

  function ehTurmaKids(evento) {
    const cats = getCategorias(evento);

    return cats.some(c => ['kids', 'vermelha', 'laranja', 'verde'].includes(c));
  }

  function coletarCategoriasPresentes() {
    const presentes = new Set();

    document.querySelectorAll('.schedule-event').forEach(ev => {
      if (!ehAula(ev)) return;

      getCategorias(ev).forEach(c => presentes.add(c));
    });

    return presentes;
  }

  function adicionarBadge(conteudo, vagasFixas, vagasDia) {
    const antigo = conteudo.querySelector('.badge-vagas-letz');
    if (antigo) antigo.remove();

    let txt = '';
    let cor = '';

    if (vagasFixas > 0) {
      txt = `✅ ${vagasFixas} VF`;
      cor = 'rgba(39,174,96,0.93)';
    } else if (vagasDia > 0) {
      txt = `⏳ ${vagasDia} VT`;
      cor = 'rgba(230,126,34,0.93)';
    }

    if (!txt) return;

    const badge = document.createElement('span');
    badge.className = 'badge-vagas-letz';

    badge.style.cssText =
      `display:inline-block;font-size:8px;font-weight:bold;color:#fff;` +
      `background:${cor};padding:1px 3px;border-radius:3px;line-height:1.3;` +
      'pointer-events:none;margin-left:4px;vertical-align:middle;white-space:nowrap;';

    badge.textContent = txt;

    const negrito = conteudo.querySelector(
      '.schedule-event-content-many-people strong, span > strong'
    );

    if (negrito) {
      const brInterno = negrito.querySelector('br');

      if (brInterno) {
        brInterno.insertAdjacentElement('beforebegin', badge);
      } else {
        negrito.appendChild(badge);
      }
    } else {
      badge.style.position = 'absolute';
      badge.style.bottom = '1px';
      badge.style.left = '1px';
      conteudo.style.position = 'relative';
      conteudo.appendChild(badge);
    }
  }

  function aplicarFiltros() {
    restaurarTudo();

    const mostrarComVaga = document.getElementById('rf-chk-vaga')?.checked;
    const mostrarExperimental = document.getElementById('rf-chk-exp')?.checked;
    const mostrarLocacao = document.getElementById('rf-chk-locacao')?.checked;
    const mostrarCoberta = document.getElementById('rf-chk-coberta')?.checked;
    const mostrarDescoberta = document.getElementById('rf-chk-descoberta')?.checked;
    const mostrarBeneficio = document.getElementById('rf-chk-beneficio')?.checked;

    const professoresSelecionados = Array.from(
      document.querySelectorAll('.rf-chk-prof:checked')
    ).map(el => el.value);

    const filtraProfessor = professoresSelecionados.length > 0;

    const horasSelecionadas = Array.from(
      document.querySelectorAll('.rf-pill-hora.ativa')
    ).map(el => parseInt(el.dataset.hora));

    const filtraHorario = horasSelecionadas.length > 0;
    const filtraQuadra = mostrarCoberta || mostrarDescoberta;

    const categoriasSelecionadas = Array.from(
      document.querySelectorAll('.rf-pill-categoria.ativa')
    ).map(el => el.dataset.categoria);

    const filtraCategoria = categoriasSelecionadas.length > 0;

    if (
      !mostrarComVaga &&
      !mostrarExperimental &&
      !mostrarLocacao &&
      !mostrarBeneficio &&
      !filtraProfessor &&
      !filtraHorario &&
      !filtraQuadra &&
      !filtraCategoria
    ) return;

    if (mostrarBeneficio) {
      document.querySelectorAll('.schedule-event').forEach(evento => {
        const conteudo = evento.querySelector('.schedule-event-content');

        if (!conteudo) {
          evento.style.display = 'none';
          return;
        }

        let passaHorario = true;

        if (filtraHorario) {
          const h = marginTopParaHora(evento.style.marginTop);
          passaHorario = h !== null && horasSelecionadas.includes(h);
        }

        evento.style.display =
          (ehBeneficio(evento) && passaHorario) ? '' : 'none';
      });

      return;
    }

    if (mostrarLocacao && filtraHorario) {
      document.querySelectorAll('.schedule-event').forEach(evento => {
        const conteudo = evento.querySelector('.schedule-event-content');

        if (!conteudo) {
          evento.style.display = 'none';
          return;
        }

        const eLocacao = conteudo.classList.contains('schedule-cluborlocation');
        const h = marginTopParaHora(evento.style.marginTop);

        evento.style.display =
          (eLocacao && h !== null && horasSelecionadas.includes(h)) ? '' : 'none';
      });

      return;
    }

    document.querySelectorAll('.schedule-event').forEach(evento => {
      const conteudo = evento.querySelector('.schedule-event-content');

      if (!conteudo) {
        evento.style.display = 'none';
        return;
      }

      const eLocacao = conteudo.classList.contains('schedule-cluborlocation');

      if (mostrarLocacao) {
        evento.style.display = eLocacao ? '' : 'none';
        return;
      }

      if (eLocacao) {
        evento.style.display = 'none';
        return;
      }

      if (!ehAula(evento)) {
        evento.style.display = 'none';
        return;
      }

      const cancelado =
        evento.classList.contains('schedule-canceled') ||
        conteudo.classList.contains('schedule-canceled');

      if (cancelado) {
        evento.style.display = 'none';
        return;
      }

      const eKids = ehTurmaKids(evento);
      const { vagasFixas, vagasDia, temExperimental } = contarAlunos(conteudo);
      const professor = getProfessor(evento);

      if (
        filtraProfessor &&
        !(professor !== null && professoresSelecionados.includes(professor))
      ) {
        evento.style.display = 'none';
        return;
      }

      if (filtraHorario) {
        const h = marginTopParaHora(evento.style.marginTop);

        if (h === null || !horasSelecionadas.includes(h)) {
          evento.style.display = 'none';
          return;
        }
      }

      if (filtraQuadra) {
        const tipo = getTipoQuadra(evento);

        if (mostrarCoberta && tipo !== 'coberta') {
          evento.style.display = 'none';
          return;
        }

        if (mostrarDescoberta && tipo !== 'descoberta') {
          evento.style.display = 'none';
          return;
        }
      }

      if (filtraCategoria) {
        const cats = getCategorias(evento);

        if (!cats.some(c => categoriasSelecionadas.includes(c))) {
          evento.style.display = 'none';
          return;
        }
      }

      let deveExibir = false;

      if (!mostrarComVaga && !mostrarExperimental) {
        deveExibir = true;
      } else {
        if (mostrarExperimental && temExperimental) {
          deveExibir = true;
        }

        if (mostrarComVaga) {
          if (eKids) {
            const lim = getLimiteKids(evento);
            const kv = contarAlunosKids(conteudo, lim);

            if (kv.vagasFixas > 0 || kv.vagasDia > 0) {
              deveExibir = true;
            }
          } else {
            if (vagasFixas > 0 || vagasDia > 0) {
              deveExibir = true;
            }
          }
        }
      }

      if (deveExibir) {
        evento.style.display = '';

        if (mostrarComVaga) {
          if (eKids) {
            const lim = getLimiteKids(evento);
            const kv = contarAlunosKids(conteudo, lim);
            adicionarBadge(conteudo, kv.vagasFixas, kv.vagasDia);
          } else {
            adicionarBadge(conteudo, vagasFixas, vagasDia);
          }
        }
      } else {
        evento.style.display = 'none';
      }
    });
  }


  // ─── Exportação de turmas atualizadas ───────────────────────────

  const CATEGORIAS_EXPORT_ADULTO = [
    { id: 'zero', label: '6º Zero (Estreante do Zero)' },
    { id: 'pratica', label: '6º Prática (Iniciante com Prática)' },
    { id: '5', label: '5ª classe' },
    { id: '4', label: '4ª classe' },
    { id: '3', label: '3ª classe' },
    { id: '2', label: '2ª classe' },
    { id: '1', label: '1ª classe' }
  ];

  const CATEGORIAS_EXPORT_KIDS = [
    { id: 'vermelha', label: 'Bola Vermelha' },
    { id: 'laranja', label: 'Bola Laranja' },
    { id: 'verde', label: 'Bola Verde' }
  ];

  function dataHojeRecife() {
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const valor = tipo => partes.find(p => p.type === tipo)?.value;
    return `${valor('year')}-${valor('month')}-${valor('day')}`;
  }

  function adicionarDiasISO(dataISO, dias) {
    const [ano, mes, dia] = dataISO.split('-').map(Number);
    const data = new Date(Date.UTC(ano, mes - 1, dia + dias));
    return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, '0')}-${String(data.getUTCDate()).padStart(2, '0')}`;
  }

  function diaSemanaISO(dataISO) {
    const [ano, mes, dia] = dataISO.split('-').map(Number);
    return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
  }

  function formatarDataCompleta(dataISO) {
    const [ano, mes, dia] = dataISO.split('-').map(Number);
    const data = new Date(Date.UTC(ano, mes - 1, dia));
    const diaSemana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][data.getUTCDay()];
    return `${diaSemana}, ${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
  }

  function normalizarTexto(texto) {
    return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function obterCategoriaExportacao(evento, modalidade) {
    const tituloOriginal = evento.getAttribute('data-original-title') || '';
    const titulo = normalizarTexto(tituloOriginal);

    if (modalidade === 'kids') {
      if (!titulo.includes('kids')) return null;
      if (titulo.includes('vermelha')) return 'vermelha';
      if (titulo.includes('laranja')) return 'laranja';
      if (titulo.includes('verde')) return 'verde';
      return null;
    }

    if (titulo.includes('kids') || titulo.includes('baby')) return null;
    if (titulo.includes('6') || titulo.includes('estreante')) {
      return titulo.includes('zero') ? 'zero' : 'pratica';
    }
    const match = titulo.match(/([1-5])\s*[°ºª]/);
    return match ? match[1] : null;
  }

  function obterFaixaEtariaKids(evento) {
    const titulo = evento.getAttribute('data-original-title') || '';
    const conteudo = evento.querySelector('.schedule-event-content')?.textContent || '';
    const texto = `${titulo} ${conteudo}`;
    const intervalo = texto.match(/\b(\d{1,2})\s*(?:-|–|—|a|até)\s*(\d{1,2})\s*(?:anos?)?\b/i);
    if (intervalo) return `${intervalo[1]}-${intervalo[2]} anos`;

    const idade = texto.match(/\b(\d{1,2})\s*anos?\b/i);
    if (idade) return `${idade[1]} anos`;

    return 'Faixa etária não identificada';
  }

  function obterHorarioExportacao(evento) {
    const hora = marginTopParaHora(evento.style.marginTop || evento.getAttribute('style')?.match(/margin-top:\s*([^;]+)/i)?.[1]);
    if (hora !== null) return `${hora}h`;

    const texto = evento.querySelector('.schedule-event-content')?.textContent || '';
    const match = texto.match(/\b([0-2]?\d):([0-5]\d)\b/);
    return match ? `${Number(match[1])}h${match[2] === '00' ? '' : `:${match[2]}`}` : null;
  }

  function obterQuadraExportacao(evento) {
    const mapaQuadras = {
      '9495': '01',
      '9496': '02',
      '9497': '03',
      '15112': '04',
      '15113': '05'
    };
    const numero = mapaQuadras[getCourtId(evento)];
    return numero ? `quadra ${numero}` : 'quadra não identificada';
  }

  function obterVagasExportacao(evento, modalidade) {
    const conteudo = evento.querySelector('.schedule-event-content');
    if (!conteudo) return { vf: 0, vt: 0 };

    if (modalidade === 'kids') {
      const vagas = contarAlunosKids(conteudo, getLimiteKids(evento));
      return { vf: vagas.vagasFixas, vt: vagas.vagasDia };
    }

    const vagas = contarAlunos(conteudo);
    return { vf: vagas.vagasFixas, vt: vagas.vagasDia };
  }

  function listarDatasDeBusca(inicio, fim) {
    const datas = [];
    for (let data = inicio; data <= fim; data = adicionarDiasISO(data, 1)) {
      if (diaSemanaISO(data) !== 0) datas.push(data);
    }
    return datas;
  }

  async function buscarAgendaDoDia(dataISO) {
    const url = `${window.location.origin}/places/royal/schedules/by_day/${dataISO}`;
    const resposta = await fetch(url, { credentials: 'same-origin' });
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    const html = await resposta.text();
    return new DOMParser().parseFromString(html, 'text/html');
  }

  function coletarTurmasDaAgenda(doc, dataISO, modalidade, categoriasSelecionadas, modo, professorSelecionado, professoresSelecionados = [], periodos = [], tipoQuadra = 'todas') {
    const resultados = [];
    doc.querySelectorAll('.schedule-event').forEach(evento => {
      if (!ehAula(evento) || !ehQuadraTenis(evento)) return;
      if (evento.classList.contains('schedule-canceled') || evento.querySelector('.schedule-event-content.schedule-canceled')) return;

      const categoria = obterCategoriaExportacao(evento, modalidade);
      if (!categoria || !categoriasSelecionadas.includes(categoria)) return;

      const professor = getProfessor(evento);
      if (!professor) return;
      if (modo === 'reposicao' && normalizarTexto(professor) !== normalizarTexto(professorSelecionado)) return;
      if (modo === 'matricula' && professoresSelecionados.length && !professoresSelecionados.some(p => normalizarTexto(p) === normalizarTexto(professor))) return;

      const horaNumero = Number((obterHorarioExportacao(evento) || '').match(/\d+/)?.[0] || 0);
      if (periodos.length) {
        const dentro = periodos.some(p =>
          (p === 'manha' && horaNumero >= 6 && horaNumero <= 12) ||
          (p === 'tarde' && horaNumero >= 13 && horaNumero <= 17) ||
          (p === 'noite' && horaNumero >= 18 && horaNumero <= 22)
        );
        if (!dentro) return;
      }
      const tipo = getTipoQuadra(evento);
      if (tipoQuadra !== 'todas' && tipo !== tipoQuadra) return;

      const vagas = obterVagasExportacao(evento, modalidade);
      const quantidade = modo === 'matricula' ? vagas.vf : vagas.vt;
      // Matrícula mantém ocorrências sem VF para localizar a primeira disponibilidade futura.
      if (modo === 'reposicao' && quantidade <= 0) return;

      const horario = obterHorarioExportacao(evento);
      if (!horario) return;

      resultados.push({
        data: dataISO,
        dia: formatarDataCompleta(dataISO),
        horario,
        professor,
        categoria,
        faixaEtaria: modalidade === 'kids' ? obterFaixaEtariaKids(evento) : '',
        quadra: obterQuadraExportacao(evento),
        vagas: quantidade,
        courtId: getCourtId(evento)
      });
    });
    return resultados;
  }

  function consolidarTurmasMatricula(resultados) {
    const mapa = new Map();

    const ordenados = [...resultados].sort((a, b) => a.data.localeCompare(b.data));
    ordenados.forEach(r => {
      const dia = diaSemanaISO(r.data);
      const chave = [
        dia,
        normalizarTexto(r.horario),
        normalizarTexto(r.quadra),
        normalizarTexto(r.professor),
        r.categoria,
        normalizarTexto(r.faixaEtaria || '')
      ].join('|');

      let grupo = mapa.get(chave);
      if (!grupo) {
        grupo = {
          primeiraOcorrencia: r.data,
          primeiraDisponibilidade: null,
          registroDisponivel: null
        };
        mapa.set(chave, grupo);
      }

      if (r.vagas > 0 && !grupo.primeiraDisponibilidade) {
        grupo.primeiraDisponibilidade = r.data;
        grupo.registroDisponivel = { ...r };
      }
    });

    const consolidados = [];
    mapa.forEach(grupo => {
      // Não exporta horários que não tiveram vaga fixa em nenhuma data consultada.
      if (!grupo.registroDisponivel) return;
      const item = { ...grupo.registroDisponivel };
      item.disponivelAPartir = grupo.primeiraDisponibilidade > grupo.primeiraOcorrencia
        ? grupo.primeiraDisponibilidade
        : null;
      consolidados.push(item);
    });

    return consolidados;
  }

  function gerarTextoTurmasExportadas(resultados, modalidade, modo, categoriasSelecionadas, inicio, fim, professoresTitulo = []) {
    const mapaCategorias = modalidade === 'kids' ? CATEGORIAS_EXPORT_KIDS : CATEGORIAS_EXPORT_ADULTO;
    const categorias = mapaCategorias.filter(c => categoriasSelecionadas.includes(c.id));
    const modalidadeLabel = modalidade === 'kids' ? 'Tênis Kids' : 'Tênis Adulto';
    const tipoBusca = modo === 'matricula' ? 'Turmas para Matrícula' : 'Turmas para Reposição';
    const dias = [
      { id: 1, label: 'Segundas-feiras' }, { id: 2, label: 'Terças-feiras' },
      { id: 3, label: 'Quartas-feiras' }, { id: 4, label: 'Quintas-feiras' },
      { id: 5, label: 'Sextas-feiras' }, { id: 6, label: 'Sábados' }
    ];
    const professores = professoresTitulo.map(abreviarProfessorExportacao);
    const resultadosExibicao = modo === 'matricula' ? consolidarTurmasMatricula(resultados) : resultados;

    let texto = `*${tipoBusca} — ${modalidadeLabel}*\n`;
    texto += `*Nível: ${categorias.map(c => c.label).join(', ')}*\n`;
    if (professores.length) texto += `*Professor${professores.length > 1 ? 'es' : ''}: ${professores.join(', ')}*\n`;
    if (modo === 'reposicao') {
      texto += `Período: ${inicio.split('-').reverse().join('/')} a ${fim.split('-').reverse().join('/')}\n`;
      texto += 'Obs: Vagas para reposição\n';
    } else {
      texto += 'Obs: Vagas para matrícula\n';
    }
    if (!resultadosExibicao.length) return texto + '\n_Nenhuma turma encontrada com os filtros selecionados._';

    categorias.forEach(cat => {
      const itensCategoria = resultadosExibicao.filter(r => r.categoria === cat.id);
      if (!itensCategoria.length) return;
      if (modalidade === 'kids') texto += `\n*${cat.label}*\n`;
      const grupos = modalidade === 'kids' && modo === 'matricula'
        ? [...new Set(itensCategoria.map(r => r.faixaEtaria))].sort((a,b) => a.localeCompare(b,'pt-BR',{numeric:true})).map(faixa => ({label:faixa,itens:itensCategoria.filter(r => r.faixaEtaria === faixa)}))
        : [{label:'',itens:itensCategoria}];
      grupos.forEach(grupo => {
        if (grupo.label) texto += `\n*${grupo.label}*\n`;
        dias.forEach(dia => {
          const doDia = grupo.itens.filter(r => diaSemanaISO(r.data) === dia.id)
            .sort((a,b) => a.data.localeCompare(b.data) || horaParaNumero(a.horario)-horaParaNumero(b.horario));
          if (!doDia.length) return;
          texto += `\n*${dia.label}*\n`;
          doDia.forEach(r => {
            const data = r.data.split('-').reverse().slice(0,2).join('/');
            const quadraMatch = String(r.quadra).match(/(?:quadra\s*)?(\d{1,2})/i);
            const quadra = quadraMatch ? String(Number(quadraMatch[1])).padStart(2,'0') : r.quadra;
            let linha = '';
            if (modo === 'reposicao') linha += `Data: *${data}* - `;
            else if (r.disponivelAPartir) linha += `Disponível a partir de *${r.disponivelAPartir.split('-').reverse().slice(0,2).join('/')}* - `;
            linha += `Horário: *${r.horario}* - Quadra: *${quadra}* - *Vagas*: ${r.vagas}`;
            if (modalidade === 'kids' && r.faixaEtaria) linha += ` - *${r.faixaEtaria}*`;
            if (modo === 'matricula' && !professoresTitulo.length) linha += ` - *Prof*: ${abreviarProfessorExportacao(r.professor)}`;
            texto += linha + '\n';
          });
        });
      });
    });
    texto += '\n_Disponibilidades sujeitas a alteração a qualquer momento._';
    return texto.trim();
  }

  function horaParaNumero(valor) {
    const m = String(valor || '').match(/(\d{1,2})/);
    return m ? Number(m[1]) : 99;
  }

  function criarControlesExportacao() {
    const hoje = dataHojeRecife();
    const fimMaximo = adicionarDiasISO(hoje, 10);
    const painel = document.getElementById('rf-export-area');
    if (!painel) return;

    let dataFimSelecionada = fimMaximo;
    const [anoHoje, mesHoje] = hoje.split('-').map(Number);
    let anoMesCalendario = { ano: anoHoje, mes: mesHoje - 1 };

    const modo = document.getElementById('rf-export-modo');
    const modalidade = document.getElementById('rf-export-modalidade');
    const profWrap = document.getElementById('rf-export-prof-wrap');
    const profInput = document.getElementById('rf-export-professor');
    const categoriasWrap = document.getElementById('rf-export-categorias');
    const listaProfessores = document.getElementById('rf-export-lista-profs');
    const professoresTenis = coletarProfessores();

    document.getElementById('rf-export-data-inicio').textContent = hoje.split('-').reverse().join('/');
    document.getElementById('rf-export-data-fim-label').textContent = dataFimSelecionada.split('-').reverse().join('/');

    function montarCalendario() {
      const nomesMeses = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
      const dias = ['D','S','T','Q','Q','S','S'];
      const container = document.getElementById('rf-cal-dias');
      const { ano, mes } = anoMesCalendario;
      document.getElementById('rf-cal-mes').textContent = `${nomesMeses[mes]} ${ano}`;
      container.innerHTML = '';
      dias.forEach(d => {
        const el = document.createElement('span');
        el.textContent = d;
        el.style.cssText = 'font-size:9px;color:#9fb0bd;padding:3px 0;font-weight:bold';
        container.appendChild(el);
      });
      const primeiroDia = new Date(Date.UTC(ano, mes, 1)).getUTCDay();
      const totalDias = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
      for (let i = 0; i < primeiroDia; i++) container.appendChild(document.createElement('span'));
      for (let dia = 1; dia <= totalDias; dia++) {
        const iso = `${ano}-${String(mes + 1).padStart(2,'0')}-${String(dia).padStart(2,'0')}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = dia;
        const invalida = iso < hoje || iso > fimMaximo;
        const selecionada = iso === dataFimSelecionada;
        btn.disabled = invalida;
        btn.style.cssText = `border:0;border-radius:50%;width:100%;max-width:25px;aspect-ratio:1;height:auto;margin:auto;padding:0;font-size:10px;box-sizing:border-box;cursor:${invalida?'not-allowed':'pointer'};background:${selecionada?'#2980b9':'transparent'};color:${selecionada?'#fff':invalida?'#7b4a4a':'#ecf0f1'};opacity:${invalida?'.45':'1'};font-weight:${selecionada?'bold':'normal'};`;
        if (!invalida) btn.addEventListener('click', () => {
          dataFimSelecionada = iso;
          document.getElementById('rf-export-data-fim-label').textContent = iso.split('-').reverse().join('/');
          montarCalendario();
          const cal = document.getElementById('rf-export-calendario');
          cal.style.display = 'none';
          document.getElementById('rf-export-cal-toggle').textContent = '📅 Alterar data final';
        });
        container.appendChild(btn);
      }
      document.getElementById('rf-cal-anterior').disabled = ano === anoHoje && mes <= mesHoje - 1;
      document.getElementById('rf-cal-proximo').disabled = `${ano}-${String(mes+1).padStart(2,'0')}` >= fimMaximo.slice(0,7);
    }
    document.getElementById('rf-cal-anterior').addEventListener('click', () => {
      if (anoMesCalendario.ano === anoHoje && anoMesCalendario.mes <= mesHoje - 1) return;
      anoMesCalendario.mes--;
      if (anoMesCalendario.mes < 0) { anoMesCalendario.mes = 11; anoMesCalendario.ano--; }
      montarCalendario();
    });
    document.getElementById('rf-cal-proximo').addEventListener('click', () => {
      const maxAno = Number(fimMaximo.slice(0,4)), maxMes = Number(fimMaximo.slice(5,7))-1;
      if (anoMesCalendario.ano > maxAno || (anoMesCalendario.ano === maxAno && anoMesCalendario.mes >= maxMes)) return;
      anoMesCalendario.mes++;
      if (anoMesCalendario.mes > 11) { anoMesCalendario.mes = 0; anoMesCalendario.ano++; }
      montarCalendario();
    });
    montarCalendario();
    const calendario = document.getElementById('rf-export-calendario');
    calendario.style.display = 'none';
    document.getElementById('rf-export-cal-toggle').addEventListener('click', () => {
      const aberto = calendario.style.display !== 'none';
      calendario.style.display = aberto ? 'none' : 'block';
      document.getElementById('rf-export-cal-toggle').textContent = aberto ? '📅 Alterar data final' : '✖ Fechar calendário';
    });

    professoresTenis.forEach(nome => {
      const option = document.createElement('option');
      option.value = nome;
      document.getElementById('rf-export-professores-lista').appendChild(option);
      const label = document.createElement('label');
      label.style.cssText = 'display:flex;align-items:center;gap:5px;margin:3px 0;color:#ecf0f1';
      const chk = document.createElement('input');
      chk.type = 'checkbox'; chk.className = 'rf-export-prof-check'; chk.value = nome; chk.style.accentColor = '#27ae60';
      const span = document.createElement('span'); span.textContent = nome;
      label.append(chk, span); listaProfessores.appendChild(label);
    });

    function atualizarControles() {
      const kids = modalidade.value === 'kids';
      const reposicao = modo.value === 'reposicao';
      profWrap.style.display = reposicao ? 'block' : 'none';
      document.getElementById('rf-export-prof-matricula').style.display = reposicao ? 'none' : 'block';
      const profLabel = profWrap.querySelector('label');
      if (profLabel) profLabel.textContent = 'Professor (obrigatório para reposição)';
      categoriasWrap.innerHTML = '';
      const lista = kids ? CATEGORIAS_EXPORT_KIDS : CATEGORIAS_EXPORT_ADULTO;
      lista.forEach(cat => {
        const label = document.createElement('label');
        label.style.cssText = 'display:inline-flex;align-items:center;gap:5px;margin:3px 8px 3px 0;font-size:11px;cursor:pointer;';
        const chk = document.createElement('input');
        chk.type = 'checkbox'; chk.className = 'rf-export-cat'; chk.value = cat.id; chk.checked = false; chk.style.accentColor = '#27ae60';
        chk.addEventListener('change', () => {
          if (chk.checked) categoriasWrap.querySelectorAll('.rf-export-cat').forEach(outro => { if (outro !== chk) outro.checked = false; });
        });
        const span = document.createElement('span'); span.textContent = cat.label;
        label.append(chk, span); categoriasWrap.appendChild(label);
      });
      document.getElementById('rf-export-vaga-info').textContent = reposicao
        ? 'Busca VT do professor selecionado, incluindo alunos faltantes.'
        : 'Busca turmas com vagas fixas (VF) para matrícula.';
    }
    modo.addEventListener('change', atualizarControles);
    modalidade.addEventListener('change', atualizarControles);
    atualizarControles();

    const todos = document.getElementById('rf-export-todos-profs');
    const selecionar = document.getElementById('rf-export-selecionar-profs');
    todos.addEventListener('change', () => {
      if (todos.checked) { selecionar.checked = false; listaProfessores.style.display = 'none'; }
      else { selecionar.checked = true; listaProfessores.style.display = 'block'; }
    });
    selecionar.addEventListener('change', () => {
      if (selecionar.checked) { todos.checked = false; listaProfessores.style.display = 'block'; }
      else { todos.checked = true; listaProfessores.style.display = 'none'; }
    });

    const horarioTodos = document.getElementById('rf-horario-todos');
    const faixas = document.getElementById('rf-horarios-faixas');
    horarioTodos.addEventListener('change', () => {
      faixas.style.display = horarioTodos.checked ? 'none' : 'block';
      if (horarioTodos.checked) document.querySelectorAll('.rf-export-periodo').forEach(c => c.checked = false);
    });
    document.querySelectorAll('.rf-export-periodo').forEach(c => c.addEventListener('change', () => {
      const algum = [...document.querySelectorAll('.rf-export-periodo')].some(x => x.checked);
      horarioTodos.checked = !algum;
      faixas.style.display = 'block';
    }));

    document.getElementById('rf-export-toggle').addEventListener('click', () => {
      const aberto = painel.style.display !== 'none';
      painel.style.display = aberto ? 'none' : 'block';
      document.getElementById('rf-export-toggle-arrow').textContent = aberto ? '▼' : '▲';
    });

    document.getElementById('rf-btn-exportar-buscar').addEventListener('click', executarBuscaExportacao);
    document.getElementById('rf-btn-exportar-copiar').addEventListener('click', copiarTextoExportacao);
  }

  async function executarBuscaExportacao() {
    const btn = document.getElementById('rf-btn-exportar-buscar');
    const status = document.getElementById('rf-export-status');
    const textarea = document.getElementById('rf-export-resultado');
    const btnCopiar = document.getElementById('rf-btn-exportar-copiar');
    const modo = document.getElementById('rf-export-modo').value;
    const modalidade = document.getElementById('rf-export-modalidade').value;
    const professor = document.getElementById('rf-export-professor').value.trim();
    const hoje = dataHojeRecife();
    const fimTexto = document.getElementById('rf-export-data-fim-label').textContent;
    const fim = fimTexto.split('/').reverse().join('-');
    const categorias = Array.from(document.querySelectorAll('.rf-export-cat:checked')).map(el => el.value);
    const professoresSelecionados = modo === 'matricula' && document.getElementById('rf-export-selecionar-profs').checked
      ? Array.from(document.querySelectorAll('.rf-export-prof-check:checked')).map(el => el.value)
      : [];
    const periodos = document.getElementById('rf-horario-todos').checked
      ? []
      : Array.from(document.querySelectorAll('.rf-export-periodo:checked')).map(el => el.value);
    const tipoQuadra = document.querySelector('input[name="rf-export-quadra"]:checked')?.value || 'todas';

    if (modo === 'reposicao' && !professor) {
      status.textContent = 'Selecione/informe o professor para buscar reposições.';
      status.style.color = '#ffb347'; return;
    }
    if (modo === 'matricula' && document.getElementById('rf-export-selecionar-profs').checked && !professoresSelecionados.length) {
      status.textContent = 'Selecione pelo menos um professor ou marque Todos os professores.';
      status.style.color = '#ffb347'; return;
    }
    if (categorias.length !== 1) {
      status.textContent = 'Selecione exatamente uma categoria.';
      status.style.color = '#ffb347'; return;
    }
    if (!fim || fim < hoje || fim > adicionarDiasISO(hoje, 10)) {
      status.textContent = 'A data final deve estar entre hoje e os próximos 10 dias.';
      status.style.color = '#ffb347'; return;
    }
    if (!document.getElementById('rf-horario-todos').checked && !periodos.length) {
      status.textContent = 'Selecione ao menos uma faixa de horário ou marque Todos.';
      status.style.color = '#ffb347'; return;
    }

    const datas = listarDatasDeBusca(hoje, fim);
    if (!datas.length) {
      status.textContent = 'O período selecionado não contém dias de segunda a sábado.';
      status.style.color = '#ffb347'; return;
    }

    btn.disabled = true; btn.style.opacity = '0.6'; btn.textContent = 'Buscando...';
    btnCopiar.style.display = 'none'; textarea.value = '';
    const barraWrap = document.getElementById('rf-export-progresso-wrap');
    const barra = document.getElementById('rf-export-progresso-barra');
    const percentual = document.getElementById('rf-export-progresso-percentual');
    const contador = document.getElementById('rf-export-progresso-contador');
    barraWrap.style.display = 'block'; barra.style.width = '0%'; percentual.textContent = '0%'; contador.textContent = `0 de ${datas.length} dias consultados`;
    const resultados = []; const erros = [];
    let processados = 0;
    try {
      for (let i = 0; i < datas.length; i++) {
        const data = datas[i];
        try {
          const doc = await buscarAgendaDoDia(data);
          resultados.push(...coletarTurmasDaAgenda(doc, data, modalidade, categorias, modo, professor, professoresSelecionados, periodos, tipoQuadra));
        } catch (erro) {
          erros.push(`${data.split('-').reverse().join('/')}: ${erro.message}`);
        } finally {
          processados++;
          const pct = Math.round((processados / datas.length) * 100);
          barra.style.width = `${pct}%`; percentual.textContent = `${pct}%`;
          contador.textContent = `${processados} de ${datas.length} dias consultados`;
        }
      }
      const profsTitulo = modo === 'reposicao' ? [professor]
        : professoresSelecionados.length ? professoresSelecionados : [];
      const texto = gerarTextoTurmasExportadas(resultados, modalidade, modo, categorias, hoje, fim, profsTitulo);
      textarea.value = texto; textarea.style.display = 'block'; btnCopiar.style.display = 'block';
      status.style.color = erros.length ? '#ffb347' : '#7ee2a8';
      status.textContent = `${resultados.length} turma(s) encontrada(s). ${datas.length - erros.length}/${datas.length} dias consultados.` +
        (erros.length ? ` Falhas: ${erros.join(' | ')}` : '');
    } catch (erro) {
      status.style.color = '#ff7675'; status.textContent = `Erro na busca: ${erro.message}`;
    } finally {
      btn.disabled = false; btn.style.opacity = '1'; btn.textContent = '🔎 Buscar turmas';
    }
  }

  async function copiarTextoExportacao() {
    const textarea = document.getElementById('rf-export-resultado');
    const btn = document.getElementById('rf-btn-exportar-copiar');
    if (!textarea || !textarea.value) return;

    try {
      await navigator.clipboard.writeText(textarea.value);
    } catch (_) {
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
    }
    btn.textContent = '✅ Copiado!';
    setTimeout(() => { btn.textContent = '📋 Copiar resultado'; }, 1500);
  }

  const LOGO_URL =
    'https://raw.githubusercontent.com/joaoriquelmee/royal-filter/main/assets/royal-filter-icon.png';

  function criarIcone() {
    const antigo = document.getElementById('royal-filter-icone');
    if (antigo) antigo.remove();

    const icone = document.createElement('div');
    icone.id = 'royal-filter-icone';

    icone.style.cssText =
      'position:fixed;top:100px;right:16px;width:76px;height:76px;' +
      'background:#1e2d3d;border:3px solid #3d5a73;border-radius:50%;' +
      'display:flex;align-items:center;justify-content:center;font-size:32px;' +
      'box-shadow:0 4px 14px rgba(0,0,0,0.5);z-index:100000;cursor:grab;' +
      'user-select:none;overflow:hidden;';

    const img = document.createElement('img');
    img.src = LOGO_URL;
    img.alt = 'Royal Filter';

    img.style.cssText =
      'width:100%;height:100%;object-fit:cover;border-radius:50%;' +
      'pointer-events:none;user-select:none;';

    img.onerror = () => {
      icone.textContent = '👑';
    };

    icone.appendChild(img);
    document.body.appendChild(icone);

    let arrastando = false;
    let moveu = false;
    let startX;
    let startY;
    let startLeft;
    let startTop;

    icone.addEventListener('mousedown', e => {
      arrastando = true;
      moveu = false;

      startX = e.clientX;
      startY = e.clientY;

      const rect = icone.getBoundingClientRect();

      startLeft = rect.left;
      startTop = rect.top;

      icone.style.cursor = 'grabbing';
      e.preventDefault();
    });

    document.addEventListener('mousemove', e => {
      if (!arrastando) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        moveu = true;
      }

      icone.style.right = 'auto';
      icone.style.left = `${startLeft + dx}px`;
      icone.style.top = `${startTop + dy}px`;
    });

    document.addEventListener('mouseup', () => {
      if (arrastando && !moveu) {
        icone.style.display = 'none';

        if (!painelMontado) {
          montarPainel();
          painelMontado = true;
        } else {
          const p = document.getElementById('royal-filter-painel');
          if (p) p.style.display = '';
        }
      }

      arrastando = false;
      icone.style.cursor = 'grab';
    });
  }

  function mostrarIcone() {
    const icone = document.getElementById('royal-filter-icone');

    if (icone) {
      icone.style.display = 'flex';
    }
  }

  function montarPainel() {
    const antigo = document.getElementById('royal-filter-painel');
    if (antigo) antigo.remove();

    const professores = coletarProfessores();
    const categoriasPresentes = coletarCategoriasPresentes();

    const painel = document.createElement('div');
    painel.id = 'royal-filter-painel';

    painel.style.cssText =
      'position:fixed;top:80px;right:16px;z-index:99999;width:240px;' +
      'background:#1e2d3d;color:#ecf0f1;border-radius:14px;padding:16px;' +
      'font-family:\'Segoe UI\',sans-serif;font-size:13px;' +
      'box-shadow:0 6px 24px rgba(0,0,0,0.5);max-height:85vh;' +
      'overflow-y:auto;scrollbar-width:thin;scrollbar-color:#3d5a73 #1e2d3d;' +
      'cursor:default;';

    painel.innerHTML = `
      <div id="rf-header" style="position:relative;display:flex;align-items:center;justify-content:center;cursor:grab;user-select:none;padding-bottom:8px">
        <span style="font-size:15px;font-weight:700;letter-spacing:1px">👑 Royal Filter</span>
        <button id="rf-btn-minimizar" style="position:absolute;right:0;top:50%;transform:translateY(-50%);background:none;border:1px solid #3d5a73;color:#95a5a6;border-radius:5px;padding:1px 7px;cursor:pointer;font-size:11px;line-height:1.4;">▼</button>
      </div>

      <div id="rf-subtitulo" style="text-align:center;font-size:10px;color:#f39c12;margin-bottom:12px">⚠️ Em desenvolvimento</div>

      <hr id="rf-hr-header" style="border-color:rgba(255,255,255,0.1);margin-bottom:12px">

      <div id="rf-corpo">
        <div style="font-size:11px;font-weight:600;text-transform:uppercase;color:#95a5a6;margin-bottom:8px;letter-spacing:.5px">Visualização</div>

        <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
          <input type="checkbox" id="rf-chk-vaga" style="accent-color:#27ae60;width:14px;height:14px;flex-shrink:0">
          <span style="white-space:nowrap;font-size:12px">Turmas com vagas ✅</span>
        </label>

        <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
          <input type="checkbox" id="rf-chk-exp" style="accent-color:#8e44ad;width:14px;height:14px;flex-shrink:0">
          <span style="white-space:nowrap;font-size:12px">Aulas com Experimentais 🧪</span>
        </label>

        <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
          <input type="checkbox" id="rf-chk-locacao" style="accent-color:#e67e22;width:14px;height:14px;flex-shrink:0">
          <span style="white-space:nowrap;font-size:12px">Horários para Locação 🤑</span>
        </label>

        <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
          <input type="checkbox" id="rf-chk-coberta" style="accent-color:#16a085;width:14px;height:14px;flex-shrink:0">
          <span style="white-space:nowrap;font-size:12px">Turmas em Coberta 🏠</span>
        </label>

        <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
          <input type="checkbox" id="rf-chk-descoberta" style="accent-color:#16a085;width:14px;height:14px;flex-shrink:0">
          <span style="white-space:nowrap;font-size:12px">Turmas em Descoberta ☀️</span>
        </label>

        <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
          <input type="checkbox" id="rf-chk-beneficio" style="accent-color:#9b59b6;width:14px;height:14px;flex-shrink:0">
          <span style="white-space:nowrap;font-size:12px">Reserva de Benefício 🎁</span>
        </label>

        <hr style="border-color:rgba(255,255,255,0.1);margin:12px 0">

        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <div style="font-size:11px;font-weight:600;text-transform:uppercase;color:#95a5a6;letter-spacing:.5px">Por Categoria</div>
          <button id="rf-btn-toggle-categorias" style="background:none;border:1px solid #3d5a73;color:#95a5a6;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;">▼ Mostrar</button>
        </div>

        <div id="rf-lista-categorias" style="display:none">
          <div id="rf-titulo-adultas" style="font-size:10px;font-weight:600;text-transform:uppercase;margin-bottom:6px;letter-spacing:.5px">CATEGORIAS ADULTAS</div>
          <div id="rf-pills-adultas" style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px"></div>
          <div id="rf-titulo-kids" style="font-size:10px;font-weight:600;text-transform:uppercase;margin-bottom:6px;letter-spacing:.5px">TURMAS KIDS</div>
          <div id="rf-pills-kids" style="display:flex;flex-wrap:wrap;gap:5px"></div>
        </div>

        <hr style="border-color:rgba(255,255,255,0.1);margin:12px 0">

        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <div style="font-size:11px;font-weight:600;text-transform:uppercase;color:#95a5a6;letter-spacing:.5px">Por Professor</div>
          <button id="rf-btn-toggle-profs" style="background:none;border:1px solid #3d5a73;color:#95a5a6;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;">▼ Mostrar</button>
        </div>

        <div id="rf-lista-profs" style="display:none;max-height:180px;overflow-y:auto;padding-right:4px;scrollbar-width:thin;scrollbar-color:#3d5a73 #1e2d3d;">
          ${professores.map(prof => `<label style="display:flex;align-items:center;gap:8px;margin-bottom:4px;cursor:pointer"><input type="checkbox" class="rf-chk-prof" value="${escaparHTML(prof)}" style="accent-color:#2980b9;width:13px;height:13px;flex-shrink:0"><span style="font-size:11px">${escaparHTML(prof)}</span></label>`).join('') || '<span style="color:#7f8c8d;font-size:11px">Nenhum professor encontrado</span>'}
        </div>

        <hr style="border-color:rgba(255,255,255,0.1);margin:12px 0">

        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <div style="font-size:11px;font-weight:600;text-transform:uppercase;color:#95a5a6;letter-spacing:.5px">Por Horário</div>
          <button id="rf-btn-toggle-horas" style="background:none;border:1px solid #3d5a73;color:#95a5a6;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;">▼ Mostrar</button>
        </div>

        <div id="rf-lista-horas" style="display:none;grid-template-columns:repeat(5,1fr);gap:5px;">
          ${Array.from({ length: 17 }, (_, i) => i + 6).map(h => `<button type="button" class="rf-pill-hora" data-hora="${h}" style="background:#2c3e50;border:1px solid #3d5a73;color:#ecf0f1;border-radius:14px;padding:5px 0;cursor:pointer;font-size:11px;font-weight:bold;text-align:center;">${h}h</button>`).join('')}
        </div>

        <hr style="border-color:rgba(255,255,255,0.1);margin:12px 0">

        <hr style="border-color:rgba(255,255,255,0.1);margin:12px 0">

        <button id="rf-export-toggle" type="button" style="width:100%;display:flex;align-items:center;justify-content:space-between;padding:8px 9px;background:#26394b;border:1px solid #3d5a73;border-radius:7px;color:#ecf0f1;cursor:pointer;font-size:11px;font-weight:700;margin:10px 0">
          <span>🔎 Exportar Turmas Atualizadas</span><span id="rf-export-toggle-arrow">▼</span>
        </button>
        <div id="rf-export-area" style="display:none;background:#172838;border:1px solid #3d5a73;border-radius:8px;padding:9px;margin-bottom:10px">
          <label style="display:block;font-size:11px;margin-bottom:4px;color:#dce6ed">Tipo de busca</label>
          <select id="rf-export-modo" style="width:100%;box-sizing:border-box;padding:6px;background:#0f1c29;color:#ecf0f1;border:1px solid #3d5a73;border-radius:5px;margin-bottom:8px;font-size:11px">
            <option value="matricula">🟢 Turmas para Matrícula</option>
            <option value="reposicao">🟠 Turmas para Reposição</option>
          </select>

          <label style="display:block;font-size:11px;margin-bottom:4px;color:#dce6ed">Modalidade</label>
          <select id="rf-export-modalidade" style="width:100%;box-sizing:border-box;padding:6px;background:#0f1c29;color:#ecf0f1;border:1px solid #3d5a73;border-radius:5px;margin-bottom:8px;font-size:11px">
            <option value="adulto">Tênis Adulto</option>
            <option value="kids">Tênis Kids</option>
          </select>

          <div id="rf-export-prof-wrap" style="display:none;margin-bottom:8px">
            <label for="rf-export-professor" style="display:block;font-size:11px;margin-bottom:4px;color:#dce6ed">Professor (obrigatório para reposição)</label>
            <input id="rf-export-professor" list="rf-export-professores-lista" type="text" placeholder="Digite ou selecione o professor" style="width:100%;max-width:100%;height:29px;box-sizing:border-box;padding:5px 7px;background:#0f1c29;color:#ecf0f1;border:1px solid #3d5a73;border-radius:5px;font-size:10px">
            <datalist id="rf-export-professores-lista"></datalist>
          </div>

          <div id="rf-export-prof-matricula" style="margin-bottom:8px">
            <label style="display:flex;align-items:center;gap:6px;font-size:11px;margin:4px 0;color:#dce6ed">
              <input id="rf-export-todos-profs" type="checkbox" checked style="accent-color:#27ae60"> Todos os professores
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-size:11px;margin:4px 0;color:#dce6ed">
              <input id="rf-export-selecionar-profs" type="checkbox" style="accent-color:#27ae60"> Selecionar professores
            </label>
            <div id="rf-export-lista-profs" style="display:none;max-height:105px;overflow:auto;padding:5px 7px;background:#0f1c29;border:1px solid #3d5a73;border-radius:5px;font-size:10px"></div>
          </div>

          <label style="display:block;font-size:11px;margin-bottom:4px;color:#dce6ed">Categorias</label>
          <div id="rf-export-categorias" style="margin-bottom:7px"></div>

          <div style="border-top:1px solid #3d5a73;padding-top:7px;margin-top:5px">
            <div style="font-size:10px;color:#dce6ed;font-weight:600;margin-bottom:4px">Faixa de horário</div>
            <label style="display:inline-flex;align-items:center;gap:4px;font-size:10px;margin-right:8px"><input id="rf-horario-todos" type="checkbox" checked> Todos</label>
            <div id="rf-horarios-faixas" style="display:none">
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:10px;margin-right:7px"><input class="rf-export-periodo" type="checkbox" value="manha"> Manhã (06–12h)</label>
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:10px;margin-right:7px"><input class="rf-export-periodo" type="checkbox" value="tarde"> Tarde (13–17h)</label>
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:10px"><input class="rf-export-periodo" type="checkbox" value="noite"> Noite (18–22h)</label>
            </div>
          </div>

          <div style="border-top:1px solid #3d5a73;padding-top:7px;margin-top:7px">
            <div style="font-size:10px;color:#dce6ed;font-weight:600;margin-bottom:4px">Tipo de quadra</div>
            <label style="display:block;font-size:10px;margin:3px 0"><input type="radio" name="rf-export-quadra" value="todas" checked> Todo tipo de quadra</label>
            <label style="display:block;font-size:10px;margin:3px 0"><input type="radio" name="rf-export-quadra" value="coberta"> Apenas cobertas (01, 02 e 04)</label>
            <label style="display:block;font-size:10px;margin:3px 0"><input type="radio" name="rf-export-quadra" value="descoberta"> Apenas descobertas (03 e 05)</label>
          </div>

          <div style="font-size:10px;color:#b8c7d1;margin:9px 0 4px">Início da busca: <strong id="rf-export-data-inicio"></strong></div>
          <div style="font-size:10px;color:#dce6ed;margin-bottom:4px">Buscar até <strong id="rf-export-data-fim-label"></strong></div>
          <button id="rf-export-cal-toggle" type="button" style="width:100%;box-sizing:border-box;text-align:left;background:#0f1c29;color:#ecf0f1;border:1px solid #3d5a73;border-radius:6px;padding:7px;font-size:10px;margin:2px 0 6px;cursor:pointer">📅 Alterar data final</button>
          <div id="rf-export-calendario" style="display:none;box-sizing:border-box;width:100%;max-width:100%;overflow:hidden;background:#0f1c29;border:1px solid #3d5a73;border-radius:7px;padding:7px;margin-bottom:8px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:7px">
              <button id="rf-cal-anterior" type="button" style="background:#26394b;color:#fff;border:1px solid #3d5a73;border-radius:5px;padding:3px 8px">‹</button>
              <strong id="rf-cal-mes" style="font-size:11px"></strong>
              <button id="rf-cal-proximo" type="button" style="background:#26394b;color:#fff;border:1px solid #3d5a73;border-radius:5px;padding:3px 8px">›</button>
            </div>
            <div id="rf-cal-dias" style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px;text-align:center;width:100%;box-sizing:border-box"></div>
            <div style="font-size:9px;color:#aab9c4;margin-top:6px">🔵 Data final selecionada · 🔴 Fora do período permitido</div>
          </div>
          <div id="rf-export-vaga-info" style="font-size:10px;color:#aab9c4;margin-bottom:8px"></div>

          <div id="rf-export-progresso-wrap" style="display:none;margin:8px 0 7px;padding:7px;background:#0f1c29;border:1px solid #3d5a73;border-radius:6px;box-sizing:border-box">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;font-size:10px"><strong>Consultando turmas...</strong><strong id="rf-export-progresso-percentual">0%</strong></div>
            <div style="width:100%;height:8px;background:#26394b;border-radius:10px;overflow:hidden"><div id="rf-export-progresso-barra" style="width:0%;height:100%;background:#20a464;border-radius:10px;transition:width .2s ease"></div></div>
            <div id="rf-export-progresso-contador" style="font-size:9px;color:#aab9c4;margin-top:5px">0 dias consultados</div>
          </div>
          <button id="rf-btn-exportar-buscar" type="button" style="width:100%;padding:8px;background:#27ae60;border:none;color:white;border-radius:6px;cursor:pointer;font-size:11px;font-weight:bold">🔎 Buscar turmas</button>
          <div id="rf-export-status" style="font-size:10px;line-height:1.4;margin-top:7px;color:#95a5a6;overflow-wrap:anywhere"></div>
          <textarea id="rf-export-resultado" readonly placeholder="O resultado da busca aparecerá aqui..." style="display:none;width:100%;height:190px;box-sizing:border-box;margin-top:8px;padding:7px;background:#0f1c29;color:#ecf0f1;border:1px solid #3d5a73;border-radius:6px;font-size:10px;font-family:monospace;resize:vertical"></textarea>
          <button id="rf-btn-exportar-copiar" type="button" style="display:none;width:100%;padding:7px;margin-top:6px;background:#16a085;border:none;color:white;border-radius:6px;cursor:pointer;font-size:11px;font-weight:bold">📋 Copiar resultado</button>
        </div>

        <div style="font-size:11px;font-weight:600;text-transform:uppercase;color:#95a5a6;margin-bottom:8px;letter-spacing:.5px">Relatório de Presença</div>

        <div style="display:flex;gap:6px;margin-bottom:8px">
          <button id="rf-btn-manha" style="flex:1;padding:7px 4px;background:#2980b9;border:none;color:white;border-radius:7px;cursor:pointer;font-size:11px;font-weight:bold">🌅 Manhã</button>
          <button id="rf-btn-tarde" style="flex:1;padding:7px 4px;background:#e67e22;border:none;color:white;border-radius:7px;cursor:pointer;font-size:11px;font-weight:bold">🌆 Tarde</button>
        </div>

        <div id="rf-relatorio-editor" style="display:none;max-height:260px;overflow-y:auto;margin-bottom:8px;"></div>

        <textarea id="rf-relatorio-texto" style="width:100%;height:150px;background:#0f1c29;color:#ecf0f1;border:1px solid #3d5a73;border-radius:7px;padding:8px;font-size:10px;font-family:monospace;resize:vertical;box-sizing:border-box;display:none;" readonly></textarea>

        <button id="rf-btn-copiar" style="width:100%;padding:6px;margin-top:6px;background:#16a085;border:none;color:white;border-radius:7px;cursor:pointer;font-size:11px;font-weight:bold;display:none;">📋 Copiar texto</button>

        <hr style="border-color:rgba(255,255,255,0.1);margin:12px 0">

        <button id="rf-btn-aplicar" style="width:100%;padding:8px;margin-bottom:6px;background:#27ae60;border:none;color:white;border-radius:7px;cursor:pointer;font-size:12px;font-weight:bold">▶ Aplicar filtros</button>

        <button id="rf-btn-restaurar" style="width:100%;padding:8px;background:#c0392b;border:none;color:white;border-radius:7px;cursor:pointer;font-size:12px;font-weight:bold">↩ Restaurar tudo</button>

        <div style="text-align:center;margin-top:14px;font-size:10px;color:#5d7a8a">Desenvolvido por <span id="rf-dev-nome" style="font-weight:700;font-size:11px;letter-spacing:1px;">Riquelme</span></div>
      </div>
    `;

    document.body.appendChild(painel);

    // ─── Neon no nome ────────────────────────────────────────────
    const nomeEl = document.getElementById('rf-dev-nome');

    nomeEl.style.color = '#00f5ff';
    nomeEl.style.textShadow =
      '0 0 6px #00f5ff, 0 0 12px #00f5ff, 0 0 20px #00c8d4';

    // ─── Títulos das categorias em branco ────────────────────────
    document.getElementById('rf-titulo-adultas').style.color = '#ffffff';
    document.getElementById('rf-titulo-kids').style.color = '#ffffff';

    criarControlesExportacao();

    // ─── Criar pílulas de categoria via DOM ──────────────────────
    function criarPilulas(containerId, categorias) {
      const container = document.getElementById(containerId);

      categorias.forEach(cat => {
        const btn = document.createElement('button');

        btn.type = 'button';
        btn.className = 'rf-pill-categoria';
        btn.dataset.categoria = cat.id;
        btn.textContent = cat.label;

        btn.setAttribute(
          'style',
          'background:' + cat.cor + ' !important;' +
          'color:' + cat.textoCor + ' !important;' +
          'border:2px solid rgba(255,255,255,0.2);' +
          'border-radius:14px;padding:5px 10px;cursor:pointer;' +
          'font-size:11px;font-weight:bold;' +
          (categoriasPresentes.has(cat.id) ? '' : 'opacity:0.35;')
        );

        if (!categoriasPresentes.has(cat.id)) {
          btn.title = 'Nenhuma turma dessa categoria hoje';
        }

        container.appendChild(btn);
      });
    }

    criarPilulas('rf-pills-adultas', CATEGORIAS_ADULTAS);
    criarPilulas('rf-pills-kids', CATEGORIAS_KIDS);

    // ─── Clique nas pílulas de categoria ─────────────────────────
    painel.addEventListener('click', e => {
      const pill = e.target.closest('.rf-pill-categoria');
      if (!pill) return;

      const ativa = pill.classList.toggle('ativa');
      const catId = pill.dataset.categoria;
      const todasCats = [...CATEGORIAS_ADULTAS, ...CATEGORIAS_KIDS];
      const cat = todasCats.find(c => c.id === catId);

      if (ativa) {
        pill.setAttribute(
          'style',
          'background:' + (cat ? cat.cor : '') + ' !important;' +
          'color:' + (cat ? cat.textoCor : '#fff') + ' !important;' +
          'border:2px solid #ffffff;' +
          'border-radius:14px;padding:5px 10px;cursor:pointer;' +
          'font-size:11px;font-weight:bold;' +
          'box-shadow:0 0 0 1px rgba(255,255,255,0.5),0 2px 6px rgba(0,0,0,0.4);' +
          'transform:scale(1.06);'
        );
      } else {
        pill.setAttribute(
          'style',
          'background:' + (cat ? cat.cor : '') + ' !important;' +
          'color:' + (cat ? cat.textoCor : '#fff') + ' !important;' +
          'border:2px solid rgba(255,255,255,0.2);' +
          'border-radius:14px;padding:5px 10px;cursor:pointer;' +
          'font-size:11px;font-weight:bold;' +
          (categoriasPresentes.has(catId) ? '' : 'opacity:0.35;')
        );
      }
    });

    // ─── Minimizar painel ────────────────────────────────────────
    document.getElementById('rf-btn-minimizar').onclick = e => {
      e.stopPropagation();
      painel.style.display = 'none';
      mostrarIcone();
    };

    // ─── Arrastar painel ─────────────────────────────────────────
    const rfHeader = document.getElementById('rf-header');
    const btnMin = document.getElementById('rf-btn-minimizar');

    let arrastando = false;
    let startX;
    let startY;
    let startLeft;
    let startTop;

    rfHeader.addEventListener('mousedown', e => {
      if (e.target === btnMin) return;

      arrastando = true;
      startX = e.clientX;
      startY = e.clientY;

      const rect = painel.getBoundingClientRect();

      startLeft = rect.left;
      startTop = rect.top;

      rfHeader.style.cursor = 'grabbing';
      e.preventDefault();
    });

    document.addEventListener('mousemove', e => {
      if (!arrastando) return;

      painel.style.right = 'auto';
      painel.style.left = `${startLeft + e.clientX - startX}px`;
      painel.style.top = `${startTop + e.clientY - startY}px`;
    });

    document.addEventListener('mouseup', () => {
      arrastando = false;
      rfHeader.style.cursor = 'grab';
    });

    // ─── Toggles ─────────────────────────────────────────────────
    const listaProfs = document.getElementById('rf-lista-profs');
    const btnToggleProfs = document.getElementById('rf-btn-toggle-profs');

    btnToggleProfs.onclick = () => {
      const vis = listaProfs.style.display === 'block';

      listaProfs.style.display = vis ? 'none' : 'block';
      btnToggleProfs.textContent = vis ? '▼ Mostrar' : '▲ Ocultar';
    };

    const listaCategorias = document.getElementById('rf-lista-categorias');
    const btnToggleCats = document.getElementById('rf-btn-toggle-categorias');

    btnToggleCats.onclick = () => {
      const vis = listaCategorias.style.display === 'block';

      listaCategorias.style.display = vis ? 'none' : 'block';
      btnToggleCats.textContent = vis ? '▼ Mostrar' : '▲ Ocultar';
    };

    const listaHoras = document.getElementById('rf-lista-horas');
    const btnToggleHoras = document.getElementById('rf-btn-toggle-horas');

    btnToggleHoras.onclick = () => {
      const vis = listaHoras.style.display === 'grid';

      listaHoras.style.display = vis ? 'none' : 'grid';
      btnToggleHoras.textContent = vis ? '▼ Mostrar' : '▲ Ocultar';
    };

    // ─── Pílulas de horário ───────────────────────────────────────
    painel.querySelectorAll('.rf-pill-hora').forEach(pill => {
      pill.onclick = () => {
        const ativa = pill.classList.toggle('ativa');

        pill.style.background = ativa ? '#2980b9' : '#2c3e50';
        pill.style.borderColor = ativa ? '#2980b9' : '#3d5a73';
      };
    });

    // ─── Exclusividade Coberta x Descoberta ──────────────────────
    const chkCoberta = document.getElementById('rf-chk-coberta');
    const chkDescoberta = document.getElementById('rf-chk-descoberta');

    chkCoberta.onchange = () => {
      if (chkCoberta.checked) chkDescoberta.checked = false;
    };

    chkDescoberta.onchange = () => {
      if (chkDescoberta.checked) chkCoberta.checked = false;
    };

    // ─── Botões principais ───────────────────────────────────────
    document.getElementById('rf-btn-aplicar').onclick = aplicarFiltros;

    document.getElementById('rf-btn-restaurar').onclick = () => {
      restaurarTudo();

      painel.querySelectorAll('input[type=checkbox]').forEach(c => {
        c.checked = false;
      });

      painel.querySelectorAll('.rf-pill-hora.ativa').forEach(pill => {
        pill.classList.remove('ativa');
        pill.style.background = '#2c3e50';
        pill.style.borderColor = '#3d5a73';
      });

      const todasCats = [...CATEGORIAS_ADULTAS, ...CATEGORIAS_KIDS];

      painel.querySelectorAll('.rf-pill-categoria.ativa').forEach(pill => {
        pill.classList.remove('ativa');

        const cat = todasCats.find(c => c.id === pill.dataset.categoria);

        pill.setAttribute(
          'style',
          'background:' + (cat ? cat.cor : '') + ' !important;' +
          'color:' + (cat ? cat.textoCor : '#fff') + ' !important;' +
          'border:2px solid rgba(255,255,255,0.2);' +
          'border-radius:14px;padding:5px 10px;cursor:pointer;' +
          'font-size:11px;font-weight:bold;' +
          (categoriasPresentes.has(pill.dataset.categoria) ? '' : 'opacity:0.35;')
        );
      });
    };

    // ─── Relatório de presença ───────────────────────────────────
    const textarea = document.getElementById('rf-relatorio-texto');
    const btnCopiar = document.getElementById('rf-btn-copiar');
    const editor = document.getElementById('rf-relatorio-editor');

    document.getElementById('rf-btn-manha').onclick = () => {
      gerarRelatorio('manha');
      btnCopiar.style.display = 'block';
      btnCopiar.textContent = '📋 Copiar texto';
    };

    document.getElementById('rf-btn-tarde').onclick = () => {
      gerarRelatorio('tarde');
      btnCopiar.style.display = 'block';
      btnCopiar.textContent = '📋 Copiar texto';
    };

    // ─── Clique nos emojis de cada professor ─────────────────────
    editor.addEventListener('click', e => {
      const botao = e.target.closest('.rf-status-btn');
      if (!botao) return;

      const linha = botao.closest('.rf-professor-linha');
      if (!linha) return;

      const hora = linha.dataset.hora;
      const indice = Number(linha.dataset.indice);
      const status = botao.dataset.status;

      const professor = dadosRelatorio[hora]?.[indice];
      if (!professor) return;

      // Clicar novamente no mesmo emoji remove a seleção.
      professor.status = professor.status === status ? '' : status;

      if (professor.status === 'ausente') {
        professor.motivo = '';
      }

      if (professor.status === 'substituido') {
        professor.substituto = '';
      }

      linha.dataset.status = professor.status;

      atualizarBotoesStatus(linha);
      atualizarTextoRelatorio();
    });

    // ─── Atualização dos campos do relatório ────────────────────
    editor.addEventListener('input', e => {
      const linha = e.target.closest('.rf-professor-linha');
      if (!linha) return;

      const hora = linha.dataset.hora;
      const indice = Number(linha.dataset.indice);
      const professor = dadosRelatorio[hora]?.[indice];

      if (!professor) return;

      if (e.target.classList.contains('rf-motivo-input')) {
        professor.motivo = e.target.value;
      }

      if (e.target.classList.contains('rf-original-input')) {
        const nomeEditado = e.target.value.trim();
        professor.nomeOriginal = nomeEditado;
      }

      if (e.target.classList.contains('rf-substituto-input')) {
        professor.substituto = e.target.value;
      }

      atualizarTextoRelatorio();
    });

    // ─── Copiar relatório ────────────────────────────────────────
    btnCopiar.onclick = () => {
      atualizarTextoRelatorio();

      navigator.clipboard.writeText(textarea.value).catch(() => {
        textarea.select();
        document.execCommand('copy');
      }).finally(() => {
        btnCopiar.textContent = '✅ Copiado!';

        setTimeout(() => {
          btnCopiar.textContent = '📋 Copiar texto';
        }, 1500);
      });
    };
  }

  salvarEstadoOriginal();
  criarIcone();

})();