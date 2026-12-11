
import { useState } from "react";
import Papa from "papaparse";

const API_URL = "http://localhost:8080";

// Required delivery CSV columns
const REQUIRED_COLUMNS = [
    "clientId",
    "deliveryDate",
    "deliveryWeek"
];

function DeliveryImport({ onImported }) {

    const [deliveries, setDeliveries] = useState([]);
    const [preview, setPreview] = useState([]);
    const [drivers, setDrivers] = useState([]);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    // Read the selected CSV file
    function handleFileChange(event) {

        const file = event.target.files?.[0];

        setDeliveries([]);
        setPreview([]);
        setError("");
        setMessage("");

        if (!file) return;

        if (!file.name.toLowerCase().endsWith(".csv")) {
            setError("Please select a CSV file.");
            return;
        }

        Papa.parse(file, {
            header: true,
            skipEmptyLines: "greedy",
            transformHeader: header => header.trim(),

            complete: results => {

                if (results.errors.length > 0) {
                    setError(results.errors[0].message);
                    return;
                }

                const columns = results.meta.fields || [];

                const missing = REQUIRED_COLUMNS.filter(
                    column => !columns.includes(column)
                );

                if (missing.length > 0) {
                    setError(
                        `Missing CSV columns: ${missing.join(", ")}`
                    );
                    return;
                }

                const records = results.data.map(row => ({
                    clientId: Number(String(row.clientId ?? "").trim()),

                    deliveryDate: String(row.deliveryDate ?? "").trim(),

                    deliveryWeek: Number(String(row.deliveryWeek ?? "").trim())
                }));

                if (records.length === 0 || records.length > 100) {
                    setError(
                        "Select a CSV containing 1 to 100 deliveries."
                    );
                    return;
                }

                const invalidRow = records.some(row =>
                    !Number.isSafeInteger(row.clientId) ||
                    row.clientId <= 0 ||
                    !/^\d{4}-\d{2}-\d{2}$/.test(row.deliveryDate) ||
                    !Number.isInteger(row.deliveryWeek) ||
                    row.deliveryWeek < 1 ||
                    row.deliveryWeek > 5
                );

                if (invalidRow) {
                    setError(
                        "Each row must contain a valid client ID, " +
                        "delivery date (YYYY-MM-DD), and delivery week (1-5)."
                    );
                    return;
                }

                setDeliveries(records);
            },

            error: err => {
                setError(err.message);
            }
        });
    }

    // Ask Ktor to preview assignments
    async function handlePreview() {

        setLoading(true);
        setError("");
        setMessage("");
        setPreview([]);

        try {

            // Load driver names
            const driversResponse = await fetch(
                `${API_URL}/drivers`
            );

            if (!driversResponse.ok) {
                throw new Error("Could not load drivers.");
            }

            const driverData = await driversResponse.json();

            // Request import preview
            const response = await fetch(
                `${API_URL}/deliveries/import/preview`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ deliveries })
                }
            );

            if (!response.ok) {
                throw new Error(
                    `Preview failed: HTTP ${response.status}`
                );
            }

            const data = await response.json();

            setDrivers(driverData);
            setPreview(data);

        } catch (err) {
            setError(err.message);

        } finally {
            setLoading(false);
        }
    }

    // Find driver name by ID
    function getDriverName(driverId) {

        if (driverId == null) {
            return "Not available";
        }

        const driver = drivers.find(
            item => item.driverId === driverId
        );

        return driver?.driverName ??
            `Driver ${driverId}`;
    }

    // Save approved deliveries to SQLite
    async function handleCommit() {

        const ready = preview.filter(
            item => item.status === "READY"
        );

        if (ready.length === 0) {
            setError("No deliveries are ready to import.");
            return;
        }

        const hasInvalid = preview.some(item =>
            ![
                "READY",
                "ALREADY_IMPORTED",
                "DUPLICATE_IN_BATCH"
            ].includes(item.status)
        );

        if (hasInvalid) {
            setError(
                "Resolve invalid deliveries before importing."
            );
            return;
        }

        // Ask for approval before modifying the database
        const confirmed = window.confirm(
            `Import ${ready.length} scheduled deliveries?`
        );

        if (!confirmed) return;

        setLoading(true);
        setError("");
        setMessage("");

        try {

            const response = await fetch(
                `${API_URL}/deliveries/import/commit`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ deliveries })
                }
            );

            if (!response.ok) {
                const detail = await response.text();

                throw new Error(
                    `Import failed (${response.status}): ${detail}`
                );
            }

            const result = await response.json();

            setMessage(
                `Import complete! ${result.imported} deliveries saved. ` +
                `${result.routesCreated} routes created. ` +
                `${result.skippedAlreadyImported} already imported, ` +
                `${result.skippedDuplicateInBatch} batch duplicates, ` +
                `${result.skippedAlreadyScheduled} already scheduled.`
            );

            // Refresh any route lists in the parent component
            if (onImported) {
                try {
                    await onImported();
                } catch (refreshError) {
                    console.error(
                        "Import saved, but route refresh failed:",
                        refreshError
                    );
                }
            }

            // Refresh preview to display ALREADY_IMPORTED statuses
            const refreshResponse = await fetch(
                `${API_URL}/deliveries/import/preview`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ deliveries })
                }
            );

            if (refreshResponse.ok) {
                setPreview(await refreshResponse.json());
            } else {
                setPreview([]);
            }

        } catch (err) {
            setError(err.message);

        } finally {
            setLoading(false);
        }
    }

    const readyCount = preview.filter(
        item => item.status === "READY"
    ).length;

    const canCommit =
        preview.length > 0 &&
        readyCount > 0 &&
        preview.every(item => [
            "READY",
            "ALREADY_IMPORTED",
            "DUPLICATE_IN_BATCH"
        ].includes(item.status));

    return (
        <div className="card mb-4">
            <div className="card-body">

                <h4>Import Scheduled Deliveries</h4>

                <p className="text-muted">
                    Upload scheduled deliveries, review the nearest
                    driver suggestions, and approve saving them.
                </p>

                {/* CSV file selection */}
                <label className="form-label">
                    Select Delivery CSV
                </label>

                <input
                    type="file"
                    accept=".csv,text/csv"
                    className="form-control mb-3"
                    onChange={handleFileChange}
                    disabled={loading}
                />

                {deliveries.length > 0 && (
                    <div className="mb-3">

                        <p>
                            <strong>Loaded:</strong>{" "}
                            {deliveries.length} delivery rows
                        </p>

                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handlePreview}
                            disabled={loading}
                        >
                            {loading
                                ? "Processing..."
                                : "Preview Driver Assignments"}
                        </button>

                    </div>
                )}

                {/* Errors and success messages */}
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

                {/* Preview results */}
                {preview.length > 0 && (
                    <>
                        <h5 className="mt-4">
                            Delivery Assignment Preview
                        </h5>

                        <p>
                            <strong>Ready to import:</strong>{" "}
                            {readyCount}
                        </p>

                        <div className="table-responsive">

                            <table className="table table-striped">

                                <thead>
                                <tr>
                                    <th>Client</th>
                                    <th>Delivery Date</th>
                                    <th>Delivery Week</th>
                                    <th>Suggested Driver</th>
                                    <th>Distance</th>
                                    <th>Status</th>
                                </tr>
                                </thead>

                                <tbody>
                                {preview.map((item, index) => (

                                    <tr key={index}>

                                        <td>
                                            {item.clientName}
                                            <div className="small text-muted">
                                                ID: {item.clientId}
                                            </div>
                                        </td>

                                        <td>{item.deliveryDate}</td>
                                        <td>Week {item.deliveryWeek}</td>

                                        <td>
                                            {getDriverName(
                                                item.suggestedDriverId
                                            )}
                                        </td>

                                        <td>
                                            {item.distanceKm == null
                                                ? "—"
                                                : `${item.distanceKm.toFixed(2)} km`}
                                        </td>

                                        <td>
                                                <span
                                                    className={
                                                        item.status === "READY"
                                                            ? "badge bg-success"
                                                            : item.status === "ALREADY_IMPORTED" ||
                                                            item.status === "DUPLICATE_IN_BATCH"
                                                                ? "badge bg-secondary"
                                                                : "badge bg-danger"
                                                    }
                                                >
                                                    {item.status}
                                                </span>
                                        </td>

                                    </tr>
                                ))}
                                </tbody>

                            </table>
                        </div>

                        {/* Confirm saving */}
                        <button
                            type="button"
                            className="btn btn-success mt-3"
                            onClick={handleCommit}
                            disabled={loading || !canCommit}
                        >
                            {loading
                                ? "Saving..."
                                : `Confirm Import (${readyCount} Ready)`}
                        </button>
                    </>
                )}

                <p className="small text-muted mt-3">
                    Previewing does not change the database.
                    Only confirming the import saves deliveries.
                </p>

            </div>
        </div>
    );
}

export default DeliveryImport;
