
import { useEffect, useState } from "react";

const API_URL = "http://localhost:8080";

const EMPTY_FORM = {
    dispatcherName: "",
    dispatcherEmail: "",
    dispatcherPhoneNumber: ""
};

function Dispatchers() {

    const [dispatchers, setDispatchers] = useState([]);
    const [form, setForm] = useState({ ...EMPTY_FORM });
    const [editingId, setEditingId] = useState(null);

    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    // Load dispatchers when the page opens
    useEffect(() => {
        loadDispatchers();
    }, []);

    async function loadDispatchers() {
        setLoading(true);
        setError("");

        try {
            const response = await fetch(
                `${API_URL}/dispatchers`
            );

            if (!response.ok) {
                throw new Error(
                    `Failed to load dispatchers: ${response.status}`
                );
            }

            const data = await response.json();
            setDispatchers(data);

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    // Update form values
    function handleChange(event) {
        const { name, value } = event.target;

        setForm(previous => ({
            ...previous,
            [name]: value
        }));
    }

    // Clear the form
    function resetForm() {
        setForm({ ...EMPTY_FORM });
        setEditingId(null);
    }

    // Add or update a dispatcher
    async function handleSubmit(event) {
        event.preventDefault();

        setError("");
        setMessage("");

        const cleanedForm = {
            dispatcherName: form.dispatcherName.trim(),
            dispatcherEmail: form.dispatcherEmail.trim(),
            dispatcherPhoneNumber:
                form.dispatcherPhoneNumber.trim()
        };

        if (
            !cleanedForm.dispatcherName ||
            !cleanedForm.dispatcherEmail ||
            !cleanedForm.dispatcherPhoneNumber
        ) {
            setError("Please fill out all fields.");
            return;
        }

        const isEditing = editingId !== null;

        const url = isEditing
            ? `${API_URL}/dispatchers/${editingId}`
            : `${API_URL}/dispatchers`;

        setSaving(true);

        try {
            const response = await fetch(url, {
                method: isEditing ? "PUT" : "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(cleanedForm)
            });

            if (!response.ok) {
                const details = await response.text();

                throw new Error(
                    `Failed to save dispatcher: ${details}`
                );
            }

            resetForm();

            setMessage(
                isEditing
                    ? "Dispatcher updated successfully!"
                    : "Dispatcher added successfully!"
            );

            await loadDispatchers();

        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    }

    // Fill the form with an existing dispatcher
    function handleEdit(dispatcher) {

        setEditingId(dispatcher.dispatcherId);

        setForm({
            dispatcherName: dispatcher.dispatcherName,
            dispatcherEmail: dispatcher.dispatcherEmail,
            dispatcherPhoneNumber:
            dispatcher.dispatcherPhoneNumber
        });

        setError("");
        setMessage("");

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });
    }

    // Delete a dispatcher
    async function handleDelete(dispatcher) {

        const confirmed = window.confirm(
            `Are you sure you want to delete ${dispatcher.dispatcherName}?`
        );

        if (!confirmed) return;

        setError("");
        setMessage("");

        try {
            const response = await fetch(
                `${API_URL}/dispatchers/${dispatcher.dispatcherId}`,
                {
                    method: "DELETE"
                }
            );

            if (!response.ok) {
                const details = await response.text();

                throw new Error(
                    `Failed to delete dispatcher: ${details}`
                );
            }

            if (editingId === dispatcher.dispatcherId) {
                resetForm();
            }

            setMessage("Dispatcher deleted successfully!");

            await loadDispatchers();

        } catch (err) {
            setError(err.message);
        }
    }

    return (
        <div className="container-fluid py-4">

            {/* Page heading */}
            <div className="d-flex justify-content-between align-items-center mb-4">

                <div>
                    <h2>Dispatcher Management</h2>

                    <p className="text-muted">
                        Utah Food Bank Routing System
                    </p>
                </div>

                <button
                    className="btn btn-outline-primary"
                    onClick={loadDispatchers}
                    disabled={loading || saving}
                >
                    Refresh
                </button>
            </div>

            {/* Success and error messages */}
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

            {/* Dispatcher summary */}
            <div className="row mb-4">
                <div className="col-md-4">
                    <div className="card shadow-sm">
                        <div className="card-body">

                            <h6 className="text-muted">
                                Total Dispatchers
                            </h6>

                            <h2>{dispatchers.length}</h2>

                        </div>
                    </div>
                </div>
            </div>

            {/* Add/Edit form */}
            <div className="card shadow-sm mb-4">
                <div className="card-body">

                    <h5 className="mb-3">
                        {editingId !== null
                            ? "Edit Dispatcher"
                            : "Add New Dispatcher"}
                    </h5>

                    <form onSubmit={handleSubmit}>

                        <div className="row g-3">

                            <div className="col-md-4">
                                <label className="form-label">
                                    Dispatcher Name
                                </label>

                                <input
                                    type="text"
                                    name="dispatcherName"
                                    className="form-control"
                                    placeholder="Enter name"
                                    value={form.dispatcherName}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <div className="col-md-4">
                                <label className="form-label">
                                    Email Address
                                </label>

                                <input
                                    type="email"
                                    name="dispatcherEmail"
                                    className="form-control"
                                    placeholder="Enter email"
                                    value={form.dispatcherEmail}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <div className="col-md-4">
                                <label className="form-label">
                                    Phone Number
                                </label>

                                <input
                                    type="tel"
                                    name="dispatcherPhoneNumber"
                                    className="form-control"
                                    placeholder="Enter phone number"
                                    value={form.dispatcherPhoneNumber}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                        </div>

                        <div className="mt-4 d-flex gap-2">

                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={saving}
                            >
                                {saving
                                    ? "Saving..."
                                    : editingId !== null
                                        ? "Update Dispatcher"
                                        : "Add Dispatcher"}
                            </button>

                            {editingId !== null && (
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={resetForm}
                                    disabled={saving}
                                >
                                    Cancel Edit
                                </button>
                            )}

                        </div>

                    </form>

                </div>
            </div>

            {/* Dispatchers table */}
            <div className="card shadow-sm">
                <div className="card-body">

                    <h5 className="mb-3">
                        Registered Dispatchers
                    </h5>

                    {loading ? (
                        <p>Loading dispatchers...</p>
                    ) : dispatchers.length === 0 ? (
                        <p className="text-muted">
                            No dispatchers registered yet.
                        </p>
                    ) : (

                        <div className="table-responsive">

                            <table className="table table-striped table-hover">

                                <thead>
                                <tr>
                                    <th>ID</th>
                                    <th>Name</th>
                                    <th>Email</th>
                                    <th>Phone Number</th>
                                    <th>Actions</th>
                                </tr>
                                </thead>

                                <tbody>

                                {dispatchers.map(dispatcher => (

                                    <tr key={dispatcher.dispatcherId}>

                                        <td>
                                            {dispatcher.dispatcherId}
                                        </td>

                                        <td>
                                            {dispatcher.dispatcherName}
                                        </td>

                                        <td>
                                            {dispatcher.dispatcherEmail}
                                        </td>

                                        <td>
                                            {dispatcher.dispatcherPhoneNumber}
                                        </td>

                                        <td>

                                            <div className="d-flex gap-2">

                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-primary"
                                                    onClick={() =>
                                                        handleEdit(dispatcher)
                                                    }
                                                >
                                                    Edit
                                                </button>

                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-danger"
                                                    onClick={() =>
                                                        handleDelete(dispatcher)
                                                    }
                                                >
                                                    Delete
                                                </button>

                                            </div>

                                        </td>

                                    </tr>
                                ))}

                                </tbody>

                            </table>

                        </div>
                    )}

                </div>
            </div>

        </div>
    );
}

export default Dispatchers;
