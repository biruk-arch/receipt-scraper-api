# Invoice Firebase Test

A simple Express server to test retrieving invoice data and logging it to Firebase Firestore.

## Setup

1. Create a Firebase service account JSON file and save it as `serviceAccountKey.json` in this folder, or set `FIREBASE_SERVICE_ACCOUNT_PATH` to the file path.
2. Set `FIREBASE_DATABASE_URL` to your Firebase database URL if required.
3. Install dependencies:

```powershell
cd C:\Users\PC\invoice-firebase-test
npm install
```

4. Start the server:

```powershell
npm start
```

## Test endpoint

Send a POST request to `http://localhost:3000/send-invoice` with JSON:

```json
{
  "invoiceNo": "DFJ6364GDE"
}
```

If Firebase is configured, the invoice response will also be saved to `invoices` collection.
