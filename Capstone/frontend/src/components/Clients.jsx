import { useCallback, useEffect, useState } from "react";
import CsvImport from "./CsvImport";
import GeocodeClients from "./GeocodeClients";
import DriverMap from "./DriverMap";
import SuggestDrivers from "./SuggestDrivers";

// Ktor backend endpoint for client management
const API_URL = "http://localhost:8080/clients";

const EMPTY_FORM = {
    clientName: "",
    clientAddress: "",
    clientCity: "",
    clientZipCode: ""
};

function Clients() {
    // Clients loaded from the Ktor backend / SQLite database
    const [clients, setClients] = useState([]);

    // Form values for adding or editing a client
    const [form, setForm] = useState({ ...EMPTY_FORM });

    // Null when adding; numeric client ID when editing
    const [editingId, setEditingId] = useState(null);

    // Feedback for client CRUD operations
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState(null);

    // GET: Load the latest clients from SQLite via Ktor.
    // Reused after CSV imports, geocoding, editing and deleting.
    const loadClients = useCallback(async () => {
        try {
            const response = await fetch(API_URL);

            if (!response.ok) {
                throw new Error(`Failed to load clients (HTTP ${response.status})`);
            }

            const data = await response.json();
            setClients(data);
            setError("");
        } catch (err) {
            setError(err.message || "Failed to load clients");
        } finally {
            setLoading(false);
        }
    }, []);

    // Load clients once when the page opens.
    useEffect(() => {
        loadClients();
    }, [loadClients]);

    // Update the form when the user types.
    function handleChange(event) {
        const { name, value } = event.target;

        setForm(previousForm => ({
            ...previousForm,
            [name]: value
        }));
    }

    // Reset the form to Add New Client mode.
    function resetForm() {
        setForm({ ...EMPTY_FORM });
        setEditingId(null);
    }

    // POST: Add a client, or PUT: Update a client.
    async function handleSubmit(event) {
        event.preventDefault();
        setError("");
        setSaving(true);

        const isEditing = editingId !== null;
        const url = isEditing ? `${API_URL}/${editingId}` : API_URL;
        const method = isEditing ? "PUT" : "POST";

        try {
            const response = await fetch(url, {
                method,
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(form)
            });

            if (!response.ok) {
                throw new Error(`Failed to save client (HTTP ${response.status})`);
            }

            resetForm();
            await loadClients();
        } catch (err) {
            setError(err.message || "Failed to save client");
        } finally {
            setSaving(false);
        }
    }

    // Populate the form when Edit is clicked.
    function handleEdit(client) {
        setEditingId(client.clientId);
        setForm({
            clientName: client.clientName ?? "",
            clientAddress: client.clientAddress ?? "",
            clientCity: client.clientCity ?? "",
            clientZipCode: client.clientZipCode ?? ""
        });
        setError("");
    }

    // DELETE: Remove a client after confirmation.
    async function handleDelete(clientId) {
        if (!window.confirm("Delete this client?")) {
            return;
        }

        setError("");
        setDeletingId(clientId);

        try {
            const response = await fetch(`${API_URL}/${clientId}`, {
                method: "DELETE"
            });

            if (!response.ok) {
                throw new Error(`Failed to delete client (HTTP ${response.status})`);
            }

            if (editingId === clientId) {
                resetForm();
            }

            await loadClients();
        } catch (err) {
            setError(err.message || "Failed to delete client");
        } finally {
            setDeletingId(null);
        }
    }

    return (
        <div>
            <h2 className="mb-4">Client Management</h2>

            {/* Errors from loading, adding, editing, or deleting clients */}
            {error && (
                <div className="alert alert-danger" role="alert">
                    {error}
                </div>
            )}

            {/* Import multiple clients from a CSV file */}
            <CsvImport onImported={loadClients} />

            {/* Select up to 10 clients to geocode at once */}
            <GeocodeClients
                clients={clients}
                onGeocoded={loadClients}
            />

            {/* Administrator's map for driver-center pins */}
            <DriverMap clients={clients} />

            {/* Calculate suggested drivers for our clients */}
            <SuggestDrivers clients={clients} />

            {/* Add or edit a single client */}
            <div className="card mb-4">
                <div className="card-body">
                    <h5>{editingId !== null ? "Edit Client" : "Add New Client"}</h5>

                    <form onSubmit={handleSubmit}>
                        <input
                            className="form-control mb-2"
                            name="clientName"
                            placeholder="Client Name"
                            aria-label="Client Name"
                            value={form.clientName}
                            onChange={handleChange}
                            disabled={saving}
                            required
                        />

                        <input
                            className="form-control mb-2"
                            name="clientAddress"
                            placeholder="Address"
                            aria-label="Address"
                            value={form.clientAddress}
                            onChange={handleChange}
                            disabled={saving}
                            required
                        />

                        <input
                            className="form-control mb-2"
                            name="clientCity"
                            placeholder="City"
                            aria-label="City"
                            value={form.clientCity}
                            onChange={handleChange}
                            disabled={saving}
                            required
                        />

                        <input
                            className="form-control mb-3"
                            name="clientZipCode"
                            placeholder="ZIP Code"
                            aria-label="ZIP Code"
                            value={form.clientZipCode}
                            onChange={handleChange}
                            disabled={saving}
                            required
                        />

                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={saving}
                        >
                            {saving
                                ? "Saving..."
                                : editingId !== null
                                    ? "Update Client"
                                    : "Add Client"}
                        </button>

                        {editingId !== null && (
                            <button
                                type="button"
                                className="btn btn-secondary ms-2"
                                onClick={resetForm}
                                disabled={saving}
                            >
                                Cancel
                            </button>
                        )}
                    </form>
                </div>
            </div>

            {/* List all clients and their geocoding status */}
            <h4>All Clients ({clients.length})</h4>

            {loading && <p>Loading clients...</p>}

            {!loading && clients.length === 0 && (
                <p className="text-muted">No clients found. Add a client or import a CSV file.</p>
            )}

            <div className="row">
                {clients.map(client => {
                    const hasCoordinates =
                        client.latitude != null && client.longitude != null;

                    return (
                        <div
                            className="col-md-6 mb-3"
                            key={client.clientId}
                        >
                            <div className="card h-100">
                                <div className="card-body">
                                    <h5>{client.clientName}</h5>

                                    <p>
                                        {client.clientAddress}
                                        <br />
                                        {client.clientCity}, {client.clientZipCode}
                                    </p>

                                    <p className="mb-2">
                                        <strong>Geocoding status:</strong>{" "}
                                        {hasCoordinates ? "Geocoded" : "Not geocoded"}
                                        <br />
                                        <strong>Latitude:</strong>{" "}
                                        {client.latitude ?? "Not available"}
                                        <br />
                                        <strong>Longitude:</strong>{" "}
                                        {client.longitude ?? "Not available"}
                                    </p>

                                    <button
                                        type="button"
                                        className="btn btn-warning btn-sm me-2"
                                        onClick={() => handleEdit(client)}
                                        disabled={deletingId === client.clientId}
                                    >
                                        Edit
                                    </button>

                                    <button
                                        type="button"
                                        className="btn btn-danger btn-sm"
                                        onClick={() => handleDelete(client.clientId)}
                                        disabled={deletingId === client.clientId}
                                    >
                                        {deletingId === client.clientId
                                            ? "Deleting..."
                                            : "Delete"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default Clients;