// js/core/pdf.js - Geração de Relatórios Diário, Mensal, Período e Etiquetas A4 (3x4) com jsPDF + AutoTable
import { formatBRL } from './ui.js';

function getJsPDF() {
  if (window.jspdf && window.jspdf.jsPDF) {
    return window.jspdf.jsPDF;
  }
  throw new Error('Biblioteca jsPDF não carregada via CDN.');
}

function drawReportHeader(doc, settings, title, periodLabel, sellerInfo = '') {
  doc.setFillColor(18, 19, 22);
  doc.rect(0, 0, 210, 36, 'F');

  doc.setTextColor(245, 197, 24);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(String(settings.brandName || 'Sua Marca').toUpperCase(), 14, 14);

  doc.setTextColor(230, 230, 230);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`CNPJ: ${settings.cnpj || '-'} | Tel: ${settings.phone || '-'} | E-mail: ${settings.email || '-'}`, 14, 21);
  doc.text(`PIX: ${settings.pix || '-'}`, 14, 27);

  doc.setTextColor(20, 20, 20);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 14, 46);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Período: ${periodLabel}`, 14, 52);
  if (sellerInfo) {
    doc.text(sellerInfo, 14, 58);
    return 65;
  }
  return 60;
}

export function generateSalesReportPDF({
  type = 'daily', // 'daily' | 'monthly' | 'period'
  settings,
  sales,
  saleItems,
  products,
  returns,
  sessions,
  periodLabel,
  activeSession
}) {
  const jsPDF = getJsPDF();
  const doc = new jsPDF('p', 'mm', 'a4');

  const titleMap = {
    daily: 'RELATÓRIO DE VENDAS DIÁRIO',
    monthly: 'RELATÓRIO DE VENDAS MENSAL',
    period: 'RELATÓRIO DE VENDAS POR PERÍODO'
  };

  let sellerHeader = '';
  if (activeSession) {
    const ab = activeSession.abertura ? new Date(activeSession.abertura).toLocaleString('pt-BR') : '-';
    const fe = activeSession.fechamento ? new Date(activeSession.fechamento).toLocaleString('pt-BR') : 'Em aberto';
    sellerHeader = `Vendedor Responsável: ${activeSession.vendedor} | Abertura: ${ab} | Fechamento: ${fe}`;
  } else if (sessions && sessions.length > 0) {
    const last = sessions[sessions.length - 1];
    const ab = last.abertura ? new Date(last.abertura).toLocaleString('pt-BR') : '-';
    const fe = last.fechamento ? new Date(last.fechamento).toLocaleString('pt-BR') : 'Em aberto';
    sellerHeader = `Última Sessão - Vendedor: ${last.vendedor} | Abertura: ${ab} | Fechamento: ${fe}`;
  }

  let cursorY = drawReportHeader(doc, settings, titleMap[type] || 'RELATÓRIO DE VENDAS', periodLabel, sellerHeader);

  // Mapas auxiliares
  const prodMap = new Map(products.map(p => [String(p.id), p]));
  const saleIds = new Set(sales.map(s => String(s.id)));
  const filteredItems = saleItems.filter(it => saleIds.has(String(it.venda_id)));
  const filteredItemIds = new Set(filteredItems.map(it => String(it.id)));
  const filteredReturns = returns.filter(r => filteredItemIds.has(String(r.venda_item_id)));

  // Abatimento de devoluções por item
  const returnedQtyByItem = {};
  filteredReturns.forEach(r => {
    const k = String(r.venda_item_id);
    returnedQtyByItem[k] = (returnedQtyByItem[k] || 0) + Number(r.quantidade || 0);
  });

  let totalBruto = 0;
  let totalDescontos = 0;
  let totalAcrescimos = 0;
  let totalLiquido = 0;
  let totalDevolvidoValor = 0;

  sales.forEach(s => {
    totalBruto += Number(s.subtotal || 0);
    totalDescontos += Number(s.desconto || 0);
    totalAcrescimos += Number(s.acrescimo || 0);
    totalLiquido += Number(s.total || 0);
  });

  filteredItems.forEach(it => {
    const devQtd = returnedQtyByItem[String(it.id)] || 0;
    totalDevolvidoValor += devQtd * Number(it.preco_unitario || 0);
  });

  // 1. Resumo Financeiro
  doc.autoTable({
    startY: cursorY,
    head: [['Qtd. Vendas', 'Subtotal Bruto', 'Descontos', 'Acréscimos (Taxas)', 'Devoluções', 'Total Líquido']],
    body: [[
      String(sales.length),
      formatBRL(totalBruto),
      formatBRL(totalDescontos),
      formatBRL(totalAcrescimos),
      formatBRL(totalDevolvidoValor),
      formatBRL(Math.max(0, totalLiquido - totalDevolvidoValor))
    ]],
    theme: 'grid',
    headStyles: { fillColor: [245, 197, 24], textColor: [18, 19, 22], fontStyle: 'bold' }
  });

  cursorY = doc.lastAutoTable.finalY + 10;

  // 2. Detalhamento das Vendas
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Vendas Realizadas', 14, cursorY);
  cursorY += 3;

  doc.autoTable({
    startY: cursorY,
    head: [['ID Venda', 'Data/Hora', 'Vendedor', 'Pagamento', 'Subtotal', 'Desc.', 'Acrésc. Taxa', 'Total']],
    body: sales.length ? sales.map(s => [
      s.id,
      `${s.data} ${s.hora || ''}`,
      s.vendedor_nome || s.vendedor_id || '-',
      s.forma_pagamento,
      formatBRL(s.subtotal),
      formatBRL(s.desconto),
      formatBRL(s.acrescimo),
      formatBRL(s.total)
    ]) : [['-', 'Nenhuma venda registrada no período', '-', '-', '-', '-', '-', '-']],
    theme: 'striped',
    styles: { fontSize: 8 },
    headStyles: { fillColor: [34, 39, 54], textColor: [255, 255, 255] }
  });

  cursorY = doc.lastAutoTable.finalY + 10;

  // 3. Devoluções Registradas
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Devoluções Abatidas', 14, cursorY);
  cursorY += 3;

  const itemMap = new Map(filteredItems.map(it => [String(it.id), it]));
  doc.autoTable({
    startY: cursorY,
    head: [['ID Dev.', 'Data', 'Produto', 'Qtd. Dev.', 'Motivo', 'Valor Abatido']],
    body: filteredReturns.length ? filteredReturns.map(r => {
      const it = itemMap.get(String(r.venda_item_id));
      const prod = it ? prodMap.get(String(it.produto_id)) : null;
      const val = it ? Number(r.quantidade || 0) * Number(it.preco_unitario || 0) : 0;
      return [
        r.id,
        r.data,
        prod ? prod.nome : (it ? it.produto_id : '-'),
        String(r.quantidade),
        r.motivo,
        formatBRL(val)
      ];
    }) : [['-', '-', 'Nenhuma devolução no período', '-', '-', '-']],
    theme: 'striped',
    styles: { fontSize: 8 },
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] }
  });

  cursorY = doc.lastAutoTable.finalY + 10;

  // 4. Ranking dos Produtos Mais Vendidos por Forma de Pagamento
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Ranking de Produtos Mais Vendidos por Forma de Pagamento', 14, cursorY);
  cursorY += 3;

  const salePayMap = new Map(sales.map(s => [String(s.id), s.forma_pagamento || 'Outros']));
  const rankMap = {};
  filteredItems.forEach(it => {
    const devQtd = returnedQtyByItem[String(it.id)] || 0;
    const netQtd = Math.max(0, Number(it.quantidade || 0) - devQtd);
    if (netQtd <= 0) return;
    const pay = salePayMap.get(String(it.venda_id)) || 'Outros';
    const prod = prodMap.get(String(it.produto_id));
    const pName = prod ? prod.nome : String(it.produto_id);
    const key = `${pay}__${pName}`;
    if (!rankMap[key]) {
      rankMap[key] = { pay, pName, qtd: 0, total: 0 };
    }
    rankMap[key].qtd += netQtd;
    rankMap[key].total += netQtd * Number(it.preco_unitario || 0);
  });

  const rankingRows = Object.values(rankMap)
    .sort((a, b) => a.pay.localeCompare(b.pay) || b.qtd - a.qtd)
    .map((r, i) => [String(i + 1), r.pay, r.pName, String(r.qtd), formatBRL(r.total)]);

  doc.autoTable({
    startY: cursorY,
    head: [['#', 'Forma de Pagamento', 'Produto', 'Qtd. Líquida', 'Faturamento']],
    body: rankingRows.length ? rankingRows : [['-', '-', 'Sem dados suficientes', '-', '-']],
    theme: 'grid',
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [34, 39, 54], textColor: [245, 197, 24] }
  });

  // 5. Ranking de Vendedores (Obrigatório no Relatório Mensal)
  if (type === 'monthly') {
    cursorY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Ranking de Vendedores do Mês', 14, cursorY);
    cursorY += 3;

    const sellerAgg = {};
    sales.forEach(s => {
      const sName = s.vendedor_nome || s.vendedor_id || 'Não identificado';
      if (!sellerAgg[sName]) {
        sellerAgg[sName] = { name: sName, count: 0, total: 0 };
      }
      sellerAgg[sName].count += 1;
      sellerAgg[sName].total += Number(s.total || 0);
    });

    const sellerRows = Object.values(sellerAgg)
      .sort((a, b) => b.total - a.total)
      .map((v, idx) => [`${idx + 1}º`, v.name, String(v.count), formatBRL(v.total)]);

    doc.autoTable({
      startY: cursorY,
      head: [['Posição', 'Vendedor', 'Qtd. Vendas', 'Total Vendido']],
      body: sellerRows.length ? sellerRows : [['-', 'Sem vendas no mês', '-', '-']],
      theme: 'grid',
      styles: { fontSize: 9 },
      headStyles: { fillColor: [245, 197, 24], textColor: [18, 19, 22] }
    });
  }

  doc.save(`relatorio_${type}_${Date.now()}.pdf`);
}

// Etiquetas A4: 3 colunas x 4 linhas centralizadas com Nome, Código, Valor e QR Code real
export async function generateProductLabelsPDF(products, settings) {
  const jsPDF = getJsPDF();
  const doc = new jsPDF('p', 'mm', 'a4');

  const pageWidth = 210;
  const pageHeight = 297;
  const cols = 3;
  const rows = 4;
  const labelsPerPage = cols * rows;

  const marginX = 12;
  const marginY = 14;
  const gapX = 6;
  const gapY = 6;

  const cellW = (pageWidth - marginX * 2 - gapX * (cols - 1)) / cols; // ~58mm
  const cellH = (pageHeight - marginY * 2 - gapY * (rows - 1)) / rows; // ~62.75mm

  // Container temporário oculto para gerar DataURL dos QR Codes via qrcodejs
  const tempDiv = document.createElement('div');
  tempDiv.style.position = 'fixed';
  tempDiv.style.left = '-9999px';
  document.body.appendChild(tempDiv);

  try {
    for (let i = 0; i < products.length; i++) {
      if (i > 0 && i % labelsPerPage === 0) {
        doc.addPage();
      }

      const indexInPage = i % labelsPerPage;
      const col = indexInPage % cols;
      const row = Math.floor(indexInPage / cols);

      const x = marginX + col * (cellW + gapX);
      const y = marginY + row * (cellH + gapY);

      const prod = products[i];

      // Borda da etiqueta
      doc.setDrawColor(180, 180, 180);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, y, cellW, cellH, 2, 2, 'S');

      const centerX = x + cellW / 2;

      // Nome da Marca / Código
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 100, 100);
      doc.text(`COD: ${prod.codigo || prod.id}`, centerX, y + 6, { align: 'center' });

      // Nome do Produto
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 15, 15);
      const splitName = doc.splitTextToSize(String(prod.nome), cellW - 6).slice(0, 2);
      doc.text(splitName, centerX, y + 12, { align: 'center' });

      // Gerar QR Code compacto {"id":..., "slot":...}
      tempDiv.innerHTML = '';
      const qrPayload = JSON.stringify({ id: prod.id, slot: prod.slot || (i + 1) });
      if (typeof window.QRCode !== 'undefined') {
        new window.QRCode(tempDiv, {
          text: qrPayload,
          width: 140,
          height: 140,
          correctLevel: window.QRCode.CorrectLevel.M
        });
        await new Promise(r => setTimeout(r, 25));
        const canvas = tempDiv.querySelector('canvas');
        const img = tempDiv.querySelector('img');
        const dataUrl = canvas ? canvas.toDataURL('image/png') : (img ? img.src : null);
        if (dataUrl) {
          const qrSize = 26;
          doc.addImage(dataUrl, 'PNG', centerX - qrSize / 2, y + 21, qrSize, qrSize);
        }
      }

      // Valor em destaque
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(0, 0, 0);
      doc.text(formatBRL(prod.preco), centerX, y + 55, { align: 'center' });

      doc.setFontSize(6.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120, 120, 120);
      doc.text(String(settings.brandName || 'Sua Marca'), centerX, y + 60, { align: 'center' });
    }

    doc.save(`etiquetas_produtos_A4_${Date.now()}.pdf`);
  } finally {
    tempDiv.remove();
  }
}

export function exportMonthlyCSV(sales, filename = 'vendas_mensal.csv') {
  const headers = ['ID', 'Data', 'Hora', 'Vendedor', 'Forma_Pagamento', 'Subtotal', 'Desconto', 'Acrescimo', 'Total'];
  const rows = sales.map(s => [
    s.id,
    s.data,
    s.hora,
    `"${String(s.vendedor_nome || s.vendedor_id || '').replace(/"/g, '""')}"`,
    `"${String(s.forma_pagamento || '').replace(/"/g, '""')}"`,
    Number(s.subtotal || 0).toFixed(2),
    Number(s.desconto || 0).toFixed(2),
    Number(s.acrescimo || 0).toFixed(2),
    Number(s.total || 0).toFixed(2)
  ].join(';'));

  const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
}
