/**
 * New Shape — Google Apps Script Seguro para Sincronização Direta com Google Sheets (Só Admin)
 *
 * COMO CONFIGURAR (3 minutos):
 * 1. Abre o teu Google Sheets privado (NÃO precisas de o tornar público — mantém em "Restrito").
 * 2. Vai a: Extensões > Apps Script.
 * 3. Apaga o código inicial e cola TODO este ficheiro.
 * 4. Guarda (Ctrl+S).
 * 5. No menu esquerdo do Apps Script, vai a Definições do projeto (ícone roda dentada) >
 *    Propriedades do script > "Adicionar propriedade do script":
 *      - Propriedade: SYNC_TOKEN
 *      - Valor: uma chave secreta longa inventada por ti (ex.: ns_prod_9f83k2m7p4q1x6z8)
 *    (Opcional) Propriedade: DEFAULT_SHEET_NAME  |  Valor: Pagamentos (ou Folha1)
 * 6. Clica em Implementar > Nova implementação > Tipo: "Aplicação Web":
 *      - Executar como: "Eu" (a tua conta Google dona da folha)
 *      - Quem tem acesso: "Qualquer pessoa" (a folha continua privada; o endpoint exige o teu SYNC_TOKEN!)
 * 7. Copia o URL gerado (termina em /exec) e cola no Painel Finanças > Google Sheets da app New Shape.
 */

function constantTimeEquals_(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  var maxLen = Math.max(strA.length, strB.length);
  var diff = strA.length ^ strB.length;
  for (var i = 0; i < maxLen; i++) {
    var codeA = i < strA.length ? strA.charCodeAt(i) : 0;
    var codeB = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0 && strA.length > 0;
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function normalizeCellValue_(val) {
  if (val === null || val === undefined) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || 'Europe/Lisbon', 'yyyy-MM-dd');
  }
  return val;
}

function readSheetPayload_(requestedSheetName) {
  var props = PropertiesService.getScriptProperties();
  var defaultTab = (props.getProperty('DEFAULT_SHEET_NAME') || '').trim();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var allSheets = ss.getSheets();
  var availableSheets = allSheets.map(function (s) {
    return s.getName();
  });

  var targetName = (requestedSheetName || defaultTab || '').trim();
  var sheet = targetName ? ss.getSheetByName(targetName) : allSheets[0];

  if (!sheet && targetName) {
    // Case-insensitive fallback match on tab name
    var lower = targetName.toLowerCase();
    for (var i = 0; i < allSheets.length; i++) {
      if (allSheets[i].getName().trim().toLowerCase() === lower) {
        sheet = allSheets[i];
        break;
      }
    }
  }

  if (!sheet) {
    return {
      ok: false,
      status: 404,
      error: 'Separador "' + targetName + '" não encontrado. Disponíveis: ' + availableSheets.join(', '),
      availableSheets: availableSheets,
    };
  }

  var values = sheet.getDataRange().getValues();
  if (!values || values.length === 0) {
    return {
      ok: true,
      sheetName: sheet.getName(),
      availableSheets: availableSheets,
      headers: [],
      rows: [],
      exportedAt: new Date().toISOString(),
    };
  }

  // First non-empty row is treated as header row
  var headerRowIdx = 0;
  for (var r = 0; r < values.length; r++) {
    var hasAny = values[r].some(function (cell) {
      return String(cell === null || cell === undefined ? '' : cell).trim() !== '';
    });
    if (hasAny) {
      headerRowIdx = r;
      break;
    }
  }

  var rawHeaders = values[headerRowIdx];
  var headers = [];
  for (var c = 0; c < rawHeaders.length; c++) {
    var h = String(rawHeaders[c] === null || rawHeaders[c] === undefined ? '' : rawHeaders[c]).trim();
    headers.push(h || 'Coluna_' + (c + 1));
  }

  var rows = [];
  for (var rowIdx = headerRowIdx + 1; rowIdx < values.length; rowIdx++) {
    var rowVals = values[rowIdx];
    var isBlank = rowVals.every(function (cell) {
      return String(cell === null || cell === undefined ? '' : cell).trim() === '';
    });
    if (isBlank) continue;

    var record = {};
    for (var colIdx = 0; colIdx < headers.length; colIdx++) {
      record[headers[colIdx]] = normalizeCellValue_(rowVals[colIdx]);
    }
    rows.push({
      rowNumber: rowIdx + 1, // 1-based Google Sheets row number for deduplication
      values: record,
    });
  }

  return {
    ok: true,
    sheetName: sheet.getName(),
    availableSheets: availableSheets,
    headers: headers,
    rows: rows,
    exportedAt: new Date().toISOString(),
  };
}

/**
 * Endpoint principal: POST com Content-Type "text/plain;charset=utf-8" e JSON no corpo:
 *   { "token": "<SYNC_TOKEN>", "sheetName": "Pagamentos" }
 * Evita preflight CORS no browser e mantém o token fora do URL/logs.
 */
function doPost(e) {
  try {
    var expectedToken = (PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN') || '').trim();
    if (!expectedToken || expectedToken.length < 8) {
      return jsonResponse_({
        ok: false,
        status: 500,
        error: 'SYNC_TOKEN não configurado em Propriedades do Script (mínimo 8 caracteres).',
      });
    }

    var bodyText = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = {};
    try {
      body = JSON.parse(bodyText);
    } catch (parseErr) {
      return jsonResponse_({ ok: false, status: 400, error: 'Corpo JSON inválido.' });
    }

    if (!constantTimeEquals_(body.token, expectedToken)) {
      return jsonResponse_({
        ok: false,
        status: 401,
        error: 'Token secreto inválido. Acesso negado.',
      });
    }

    return jsonResponse_(readSheetPayload_(body.sheetName || ''));
  } catch (err) {
    return jsonResponse_({
      ok: false,
      status: 500,
      error: err && err.message ? err.message : 'Erro interno no Apps Script.',
    });
  }
}

/**
 * GET apenas confirma que o serviço está ativo sem expor quaisquer dados.
 */
function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'New Shape Secure Sheets Sync',
    message: 'Endpoint ativo. Envia POST com token válido para sincronizar.',
  });
}
