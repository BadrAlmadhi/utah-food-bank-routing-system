
import { useState } from "react";

const API_URL = "http://localhost:8080";

function SuggestDrivers({ clients = [] }) {

    // Store the driver suggestions
    const [suggestions, setSuggestions] = useState([]);

    // Track loading and errors
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    // Request nearest-driver suggestions from Kotlin
    async function handleSuggestDrivers() {

        setLoading(true);
        setError("");
        setSuggestions([]);

        try {
            // Retrieve the existing drivers
            const driversResponse = await fetch(
                `${API_URL}/drivers`
            );

            if (!driversResponse.ok) {
                throw new Error("Failed to load drivers");
            }

            const drivers = await driversResponse.json();

            // First version: limit testing to 20 clients
            // Later we'll create a bulk assignment endpoint
            const testClients = clients.slice(0, 20);

            const results = [];

            for (const client of testClients) {

                try {
                    const response = await fetch(
                        `${API_URL}/clients/${client.clientId}/suggest-driver`
                    );

                    if (!response.ok) {
                        throw new Error(
                            `No suggestion available (${response.status})`
                        );
                    }

                    const suggestion = await response.json();

                    // Find the driver's name using their ID
                    const driver = drivers.find(
                        item => item.driverId === suggestion.driverId
                    );

                    results.push({
                        ...suggestion,
                        driverName: driver?.driverName ??
                            `Driver ${suggestion.driverId}`,
                        status: "Success"
                    });

                } catch (err) {
                    // Keep other results even if one client fails
                    results.push({
                        clientId: client.clientId,
                        clientName: client.clientName,
                        zipCode: client.clientZipCode,
                        driverName: "Not available",
                        distanceKm: null,
                        status: err.message
                    });
                }
            }

            setSuggestions(results);

        } catch (err) {
            setError(err.message);

        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="card mb-4">
            <div className="card-body">

                <h4>Automatic Driver Suggestions</h4>

                <p className="text-muted">
                    Find the closest driver center for each
                    client's ZIP code.
                </p>

                <button
                    className="btn btn-primary mb-3"
                    onClick={handleSuggestDrivers}
                    disabled={loading || clients.length === 0}
                >
                    {loading
                        ? "Calculating..."
                        : "Suggest Drivers"}
                </button>

                {error && (
                    <div className="alert alert-danger">
                        {error}
                    </div>
                )}

                {clients.length > 20 && (
                    <p className="text-muted">
                        Showing suggestions for the first
                        20 clients in this test version.
                    </p>
                )}

                {suggestions.length > 0 && (
                    <div className="table-responsive">

                        <table className="table table-striped">

                            <thead>
                            <tr>
                                <th>Client</th>
                                <th>ZIP Code</th>
                                <th>Suggested Driver</th>
                                <th>Distance (km)</th>
                            </tr>
                            </thead>

                            <tbody>
                            {suggestions.map(suggestion => (
                                <tr key={suggestion.clientId}>

                                    <td>
                                        {suggestion.clientName}
                                    </td>

                                    <td>
                                        {suggestion.zipCode}
                                    </td>

                                    <td>
                                        {suggestion.driverName}
                                    </td>

                                    <td>
                                        {suggestion.distanceKm == null
                                            ? suggestion.status
                                            : suggestion.distanceKm.toFixed(2)}
                                    </td>

                                </tr>
                            ))}
                            </tbody>

                        </table>

                    </div>
                )}

                <p className="text-muted small">
                    These are geographic suggestions only.
                    No routes or delivery assignments
                    are changed.
                </p>

            </div>
        </div>
    );
}

export default SuggestDrivers;
