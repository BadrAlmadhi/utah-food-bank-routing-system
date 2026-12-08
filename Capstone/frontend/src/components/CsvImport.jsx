
import { useState } from "react";
import Papa from "papaparse";

const API_URL = "http://localhost:8080/clients";

function CsvImport({ onImported }) {

    // Store CSV rows
    const [clients, setClients] = useState([]);

    // Store messages
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    // Prevent repeated imports while saving
    const [importing, setImporting] = useState(false);

    // Read the CSV file when selected
    function handleFileChange(event) {

        const file = event.target.files[0];

        if (!file) return;

        setClients([]);
        setMessage("");
        setError("");

        // Convert CSV rows into JavaScript objects
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,

            complete: results => {

                // Check for CSV parsing errors
                if (results.errors.length > 0) {
                    setError("Failed to read CSV file.");
                    return;
                }

                const required = [
                    "clientName",
                    "clientAddress",
                    "clientCity",
                    "clientZipCode"
                ];

                // Make sure the CSV has the correct columns
                const columns = results.meta.fields || [];

                if (required.some(field => !columns.includes(field))) {
                    setError("CSV columns do not match the required format.");
                    return;
                }

                // Remove rows missing required information
                const validClients = results.data.filter(client =>
                    required.every(field =>
                        String(client[field] ?? "").trim() !== ""
                    )
                );

                if (validClients.length !== results.data.length) {
                    setError("Some CSV rows have missing required fields.");
                    return;
                }

                setClients(validClients);
            },

            error: err => setError(err.message)
        });
    }

    // Send clients to Ktor
    async function handleImport() {

        setImporting(true);
        setError("");
        setMessage("");

        let imported = 0;

        try {
            // Retrieve existing clients to avoid duplicate addresses
            const existingResponse = await fetch(API_URL);

            if (!existingResponse.ok) {
                throw new Error("Failed to load existing clients");
            }

            const existing = await existingResponse.json();

            const makeKey = client => [
                client.clientAddress,
                client.clientCity,
                client.clientZipCode
            ].map(value => String(value ?? "").trim().toLowerCase())
                .join("|");

            const existingKeys = new Set(existing.map(makeKey));

            let skipped = 0;

            for (const client of clients) {

                const key = makeKey(client);

                // Skip duplicate addresses
                if (existingKeys.has(key)) {
                    skipped++;
                    continue;
                }

                const response = await fetch(API_URL, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        clientName: client.clientName.trim(),
                        clientAddress: client.clientAddress.trim(),
                        clientCity: client.clientCity.trim(),
                        clientZipCode: client.clientZipCode.trim()
                    })
                });

                if (!response.ok) {
                    throw new Error(
                        `Failed to import a client (${response.status})`
                    );
                }

                existingKeys.add(key);
                imported++;
            }

            setMessage(
                `${imported} clients imported, ${skipped} duplicates skipped.`
            );

            // Refresh the existing Clients page
            if (onImported) {
                await onImported();
            }

        } catch (err) {
            setError(err.message);
        } finally {
            setImporting(false);
        }
    }

    return (
        <div className="card mb-4">
            <div className="card-body">

                <h4>Import Clients from CSV</h4>

                <p>Upload a CSV file to import multiple clients.</p>

                <input
                    type="file"
                    accept=".csv"
                    className="form-control mb-3"
                    onChange={handleFileChange}
                    disabled={importing}
                />

                {error && (
                    <div className="alert alert-danger">
                        {error}
                    </div>
                )}

                {message && (
                    <div className="alert alert-success">
                        {message}
                    </div>
                )}

                {/* Preview clients before importing */}
                {clients.length > 0 && (
                    <>
                        <h5>CSV Preview ({clients.length} clients)</h5>

                        <div className="table-responsive">
                            <table className="table table-striped">
                                <thead>
                                <tr>
                                    <th>Name</th>
                                    <th>Address</th>
                                    <th>City</th>
                                    <th>ZIP</th>
                                </tr>
                                </thead>

                                <tbody>
                                {clients.slice(0, 20).map((client, index) => (
                                    <tr key={index}>
                                        <td>{client.clientName}</td>
                                        <td>{client.clientAddress}</td>
                                        <td>{client.clientCity}</td>
                                        <td>{client.clientZipCode}</td>
                                    </tr>
                                ))}
                                </tbody>
                            </table>
                        </div>

                        <button
                            className="btn btn-success"
                            onClick={handleImport}
                            disabled={importing}
                        >
                            {importing
                                ? "Importing..."
                                : `Import ${clients.length} Clients`}
                        </button>
                    </>
                )}

            </div>
        </div>
    );
}

export default CsvImport;
