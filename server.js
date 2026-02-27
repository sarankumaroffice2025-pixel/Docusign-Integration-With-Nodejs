const express = require("express");
const docusign = require("docusign-esign");
const fs = require("fs");
require("dotenv").config();

const app = express();
const port = 3000;
app.use(express.json());
async function acces_token() {
  try {
    const apiClient = new docusign.ApiClient();
    apiClient.setBasePath(process.env.DOCUSIGN_BASE_PATH);
    apiClient.setOAuthBasePath(process.env.DOCUSIGN_OAUTH_BASE_PATH);
    const privateKey = fs.readFileSync("./DocuSign Credentials.txt");
    const results = await apiClient.requestJWTUserToken(
      process.env.DOCUSIGN_INTEGRATION_KEY,
      process.env.DOCUSIGN_USER_ID,
      ["signature", "impersonation"],
      privateKey,
      3600,
    );
    const accessToken = results.body.access_token;
    console.log("Access Token:", accessToken.substring(0, 20) + "...");
    return accessToken;
  } catch (error) {
    console.error("DocuSign Error:", error.response?.body || error.message);

    res.status(500).json({
      error: error.response?.body || error.message,
    });
  }
}

app.post("/signApproval", async (req, res) => {
  try {
    const accessToken = await acces_token();

    // Create API client and add the token
    const apiClient = new docusign.ApiClient();
    apiClient.setBasePath(process.env.DOCUSIGN_BASE_PATH);
    apiClient.addDefaultHeader("Authorization", `Bearer ${accessToken}`);

    // ← This line was missing!
    const envelopesApi = new docusign.EnvelopesApi(apiClient);

    // Envelope Creation
    const envelope = new docusign.EnvelopeDefinition();
    envelope.emailSubject = "Please Sign This Test Document";

    // Document from request body (base64)
    const document = new docusign.Document();
    document.documentBase64 = req.body.file; // base64 string from frontend
    document.name = "ApprovalAgreement.pdf";
    document.fileExtension = "pdf";
    document.documentId = "1";
    envelope.documents = [document];

    // Signer details from request body
    const signer = new docusign.Signer();
    signer.email = req.body.signerEmail;
    signer.name = req.body.signerName;
    signer.recipientId = "1";
    signer.routingOrder = "1";

    // Signing area (fixed position for now)
    const signHere = new docusign.SignHere();
    signHere.documentId = "1";
    signHere.pageNumber = "1";
    signHere.xPosition = "400";
    signHere.yPosition = "500";
    signer.tabs = new docusign.Tabs();
    signer.tabs.signHereTabs = [signHere];

    envelope.recipients = new docusign.Recipients();
    envelope.recipients.signers = [signer];

    envelope.status = "sent"; // Send immediately

    // Create and send the envelope
    const result = await envelopesApi.createEnvelope(
      process.env.DOCUSIGN_API_ACCOUNT_ID,
      { envelopeDefinition: envelope },
    );

    console.log("Envelope sent! ID:", result.envelopeId);
    console.log("Signer should receive email shortly.");

    // Send success response to frontend
    res.json({
      success: true,
      envelopeId: result.envelopeId,
      message: "Document sent for signature",
    });
  } catch (error) {
    console.error(
      "Error in signApproval:",
      error.response?.body || error.message,
    );
    res.status(500).json({
      success: false,
      error:
        error.response?.body?.message ||
        "Failed to send document for signature",
    });
  }
});
// GET /download-signed/:envelopeId
app.get('/download-signed/:envelopeId', async (req, res) => {
  try {
    const envelopeId = req.params.envelopeId;

    // Reuse your access token function
    const accessToken = await acces_token();

    const apiClient = new docusign.ApiClient();
    apiClient.setBasePath(process.env.DOCUSIGN_BASE_PATH);
    apiClient.addDefaultHeader('Authorization', `Bearer ${accessToken}`);

    const envelopesApi = new docusign.EnvelopesApi(apiClient);
    const documentBytes = await envelopesApi.getDocument(
      process.env.DOCUSIGN_API_ACCOUNT_ID,
      envelopeId,
      'combined'          // ← this is the key: 'combined' gives one PDF with everything
    );

    // Set headers so browser downloads it as PDF
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="signed_${envelopeId}.pdf"`);
    res.setHeader('Content-Length', documentBytes.length);

    // Send the binary PDF data
    res.send(documentBytes);

  } catch (error) {
    console.error('Download error:', error.response?.body || error.message);
    res.status(500).json({
      error: 'Failed to download signed document',
      details: error.response?.body?.message || error.message
    });
  }
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
