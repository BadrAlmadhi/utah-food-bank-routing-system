
import { useState } from "react";

const API_URL = "http://localhost:8080/clients/geocode-batch";

function GeocodeClients({ clients, onGeocoded }) {

    // Store selected client IDs
    const [selectedIds, setSelectedIds] = useState([]);

    // State abbreviation used for geocoding
    const [state, setState] = useState("UT");

    // Track API requests and feedback
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    // Select or deselect a client
    function toggleClient(clientId) {
        setSelectedIds(previous =>
            previous.includes(clientId)
                ? previous.filter(id => id !== clientId)
                : [...previous, clientId]
        );
    }

    // Send selected clients to Ktor
    async function handleGeocode() {
        setError("");
        setMessage("");

        if (selectedIds.length === 0) {
            setError("Select at least one client.");
            return;
        }

        if (selectedIds.length > 10) {
            setError("Select up to 10 clients at a time.");
            return;
        }

        if (!/^[A-Za-z]{2}$/.test(state.trim())) {
            setError("Enter a valid two-letter state abbreviation.");
            return;
        }

        setLoading(true);

        try {
            const response = await fetch(API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    clientIds: selectedIds,
                    state: state.trim().toUpperCase()
                })
            });

            if (!response.ok) {
                throw new Error(
                    `Geocoding failed (${response.status})`
                );
            }

            const result = await response.json();

            setMessage(
                `${result.geocoded} geocoded, ` +
                `${result.skipped} skipped, ` +
                `${result.failedClientIds.length} failed.`
            );

            // Clear selection and refresh clients
            setSelectedIds([]);

            if (onGeocoded) {
                await onGeocoded();
            }

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="card mb-4">
            <div className="card-body">

                <h4>Geocode Clients</h4>

                <p className="text-muted">
                    Select clients missing coordinates.
                    Use public test addresses until geocoding
                    real recipient data is approved.
                </p>

                {/* State for the selected addresses */}
                <label className="form-label">
                    State Abbreviation
                </label>

                <input
                    className="form-control mb-3"
                    value={state}
                    onChange={event => setState(event.target.value)}
                    maxLength={2}
                    disabled={loading}
                />

                {/* Available clients without coordinates */}
                {clients
                    .filter(client =>
                        client.latitude == null ||
                        client.longitude == null
                    )
                    .map(client => (
                        <div className="form-check mb-2" key={client.clientId}>
                            <input
                                className="form-check-input"
                                type="checkbox"
                                id={`geocode-${client.clientId}`}
                                checked={selectedIds.includes(client.clientId)}
                                onChange={() => toggleClient(client.clientId)}
                                disabled={loading}
                            />

                            <label
                                className="form-check-label"
                                htmlFor={`geocode-${client.clientId}`}
                            >
                                {client.clientName} — {client.clientAddress}
                            </label>
                        </div>
                    ))}

                {/* Feedback */}
                {error && (
                    <div className="alert alert-danger mt-3">
                        {error}
                    </div>
                )}

                {message && (
                    <div className="alert alert-success mt-3">
                        {message}
                    </div>
                )}

                <button
                    className="btn btn-primary mt-3"
                    onClick={handleGeocode}
                    disabled={loading || selectedIds.length === 0}
                >
                    {loading
                        ? "Geocoding..."
                        : `Geocode Selected Clients (${selectedIds.length})`}
                </button>

            </div>
        </div>
    );
}

export default GeocodeClients;
