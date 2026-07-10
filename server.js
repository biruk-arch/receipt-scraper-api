const express = require('express');
const cors = require('cors');
const axios = require('axios');
const cheerio = require('cheerio');

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const app = express();
app.use(cors());
app.use(express.json());

const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './serviceAccountKey.json';
let db = null;

try {
  const serviceAccount = require(serviceAccountPath);
  initializeApp({
    credential: cert(serviceAccount)
  });
  db = getFirestore();
  console.log('✅ Firebase initialized successfully!');
} catch (initError) {
  console.error('Firebase initialization error:', initError.message);
}

app.post('/send-invoice', async (req, res) => {
  console.log('🔥 /send-invoice reached');

  const invoiceNo = req.body.invoiceNo || (typeof req.body === 'string' ? req.body : null);
  
  if (!invoiceNo) {
    return res.status(400).json({
      success: false,
      message: 'invoiceNo is required in the request body',
    });
  }

  try {
    const response = await axios.get(
      `https://transactioninfo.ethiotelecom.et/receipt/${invoiceNo}`
    );

    const htmlData = response.data;
    const $ = cheerio.load(htmlData);

    // Convert entire page text content into a single block of searchable clean string
    const pageText = $('body').text().replace(/\s+/g, ' ').trim();

    // Helper function to extract text after a phrase using a dynamic regex pattern
    const extractWithRegex = (pattern, textData) => {
      const match = textData.match(pattern);
      return match && match[1] ? match[1].trim() : 'N/A';
    };

// 1. Precise positional mapping with clean, dynamic fallback traversal
   const structuredInvoice = {
      tinNo: extractWithRegex(/TIN\s*No\.?\s*([\d]+)/i, pageText),
      vatRegNo: extractWithRegex(/VAT\s*Reg\.?\s*No\.?\s*([\d]+)/i, pageText),
      vatRegDate: extractWithRegex(/VAT\s*Reg\.?\s*Date\s*([\d\/]+)/i, pageText),
      
    // DYNAMIC FIX: Unified, multi-strategy extraction for top corporate info block
      poBox: (() => {
        // Strategy 1: Look for exact localized text pattern anywhere in the page body
        const match = pageText.match(/P\.?O\.?\s*Box\s*(.*?)(?=Tel\.?|$)/i);
        if (match && match[1] && match[1].trim().length > 3) return match[1].trim();

        // Strategy 2: Table layout DOM step iteration
        let found = null;
        $('td, div, th').each(function() {
          const txt = $(this).text().trim();
          if (/\bP\.?O\.?\s*Box\b/i.test(txt)) {
            const nextVal = $(this).next().text().trim();
            if (nextVal && !/Tel/i.test(nextVal)) { found = nextVal; return false; }
          }
        });
        return found || 'N/A';
      })(),
             
      tel: (() => {
        // Strategy 1: Target whatever comes exactly after the literal label "Tel." in the flat layout string
        const match = pageText.match(/Tel\.?\s*([\d\+\(\)\s\-]{7,25})/i);
        if (match && match[1]) return match[1].trim();

        // Strategy 2: Look for standard international phone blocks near the upper header
        const fallbackMatch = pageText.match(/(251\s*\(0\)\s*[\d\s\-]{7,20})/i);
        if (fallbackMatch && fallbackMatch[1]) return fallbackMatch[1].trim();

        // Strategy 3: HTML DOM element parsing
        let found = null;
        $('td, div, th').each(function() {
          const txt = $(this).text().trim();
          if (/\bTel\b/i.test(txt)) {
            const nextVal = $(this).next().text().trim();
            if (nextVal && /[0-9]/.test(nextVal)) { found = nextVal; return false; }
          }
        });
        return found || 'N/A';
      })(),
      
      payerName: extractWithRegex(/Payer\s*Name\s*(.*?)(?=የከፋይ|$)/i, pageText), 
      payerTelebirrNo: extractWithRegex(/Payer\s*telebirr\s*no\.?\s*([\d\*]+)/i, pageText),
      payerAccountType: extractWithRegex(/Payer\s*account\s*type\s*([A-Za-z\s]+?)(?=Payer|የከፋይ|$)/i, pageText),
      
      creditedPartyName: extractWithRegex(/Credited\s*Party\s*name\s*(.*?)(?=የገንዘብ|$)/i, pageText), 
      creditedPartyAccountNo: extractWithRegex(/Credited\s*party\s*account\s*no\s*([\d\*]+)/i, pageText),
      transactionStatus: extractWithRegex(/transaction\s*status\s*([A-Za-z]+)/i, pageText),
      
      invoiceNo: invoiceNo,
      
      paymentDate: extractWithRegex(new RegExp(invoiceNo + '\\s*([\\d\\-:\\s]{19})', 'i'), pageText),
      settledAmount: extractWithRegex(new RegExp(invoiceNo + '\\s*[\\d\\-:\\s]{19}\\s*([\\d\\s\\.]+\\s*Birr)', 'i'), pageText),
      
      totalPaidAmount: extractWithRegex(/Total\s*Paid\s*Amount\s*([\d\.]+\s*Birr)/i, pageText) || extractWithRegex(/Total\s*Paid\s*Amount\s*([\d\s]+Birr)/i, pageText),
      totalAmountInWord: extractWithRegex(/Total\s*Amount\s*in\s*word\s*(.*?)(?=የክፍያ|$)/i, pageText), 
      paymentMode: extractWithRegex(/Payment\s*Mode\s*([A-Za-z]+)/i, pageText),
      paymentReason: extractWithRegex(/Payment\s*Reason\s*(.*?)(?=የክፍያ|$)/i, pageText), 
      paymentChannel: extractWithRegex(/Payment\s*channel\s*([A-Za-z\/]+)/i, pageText)
    };

    if (db) {
      const docRef = await db.collection('invoices').add({
        ...structuredInvoice,
        rawHtmlBackup: htmlData, 
        receivedAt: FieldValue.serverTimestamp(),
      });

      return res.json({
        success: true,
        invoiceId: docRef.id,
        invoiceData: structuredInvoice, 
      });
    }

    return res.json({
      success: true,
      invoiceData: structuredInvoice,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: error.message,
      data: error.response?.data,
      status: error.response?.status,
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});