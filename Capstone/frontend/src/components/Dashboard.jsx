
import { useEffect, useState } from "react";

const API_URL = "http://localhost:8080";

function Dashboard() {
    const [clients, setClients] = useState([]);
    const [drivers, setDrivers] = useState([]);
    const [routes, setRoutes] = useState([]);
    const [deliveries, setDeliveries] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [selectedDate, setSelectedDate] = useState("");

    useEffect(() => {
        loadDashboard();
    }, []);

    async function loadDashboard() {
        setLoading(true);
        setError("");

        try {
            // Fetch the main data from Kotlin Ktor
            const responses = await Promise.all([
                fetch(`${API_URL}/clients`),
                fetch(`${API_URL}/drivers`),
                fetch(`${API_URL}/routes`)
            ]);

            if (responses.some(response => !response.ok)) {
                throw new Error("Failed to load dashboard data");
            }

            const [
                clientsData,
                driversData,
                routesData
            ] = await Promise.all(
                responses.map(response => response.json())
            );

            setClients(clientsData);
            setDrivers(driversData);
            setRoutes(routesData);

            // Load deliveries belonging to every route
            const deliveryGroups = await Promise.all(
                routesData.map(async route => {
                    const response = await fetch(
                        `${API_URL}/routes/${route.routeId}/deliveries`
                    );

                    if (!response.ok) {
                        throw new Error(
                            `Could not load route ${route.routeId}`
                        );
                    }

                    const stops = await response.json();

                    return stops.map(stop => ({
                        ...stop,
                        routeId: route.routeId,
                        driverId: route.driverId,
                        deliveryDate: route.deliveryDate
                    }));
                })
            );

            setDeliveries(deliveryGroups.flat());

            // Automatically select the latest scheduled date
            const dates = [
                ...new Set(
                    routesData.map(route => route.deliveryDate)
                )
            ].sort().reverse();

            setSelectedDate(previous =>
                dates.includes(previous)
                    ? previous
                    : (dates[0] || "")
            );

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    // Deliveries for the currently selected date
    const dateDeliveries = deliveries.filter(
        delivery => delivery.deliveryDate === selectedDate
    );

    const dateRoutes = routes.filter(
        route => route.deliveryDate === selectedDate
    );

    // Calculate counts for delivery statuses
    const pendingCount = dateDeliveries.filter(
        delivery =>
            (delivery.status || "Pending").toLowerCase() === "pending"
    ).length;

    const completedCount = dateDeliveries.filter(
        delivery =>
            (delivery.status || "").toLowerCase() === "completed"
    ).length;

    const availableDates = [
        ...new Set(routes.map(route => route.deliveryDate))
    ].sort().reverse();

    function driverName(driverId) {
        return drivers.find(
            driver => driver.driverId === driverId
        )?.driverName || `Driver ${driverId}`;
    }

    if (loading) {
        return <p>Loading dashboard...</p>;
    }

    return (
        <div className="container-fluid py-4">

            <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h2>Dispatcher Dashboard</h2>
                    <p className="text-muted">
                        Utah Food Bank Routing System
                    </p>
                </div>

                <button
                    className="btn btn-outline-primary"
                    onClick={loadDashboard}
                >
                    Refresh
                </button>
            </div>

            {error && (
                <div className="alert alert-danger">
                    {error}
                </div>
            )}

            {/* Summary Cards */}
            <div className="row g-3 mb-4">

                {[
                    {
                        title: "Total Clients",
                        value: clients.length
                    },
                    {
                        title: "Registered Drivers",
                        value: drivers.length
                    },
                    {
                        title: "Total Routes",
                        value: routes.length
                    },
                    {
                        title: "Total Scheduled Deliveries",
                        value: deliveries.length
                    }
                ].map(card => (
                    <div
                        key={card.title}
                        className="col-12 col-md-6 col-xl-3"
                    >
                        <div className="card h-100 shadow-sm">
                            <div className="card-body">
                                <p className="text-muted mb-2">
                                    {card.title}
                                </p>
                                <h2 className="mb-0">
                                    {card.value}
                                </h2>
                            </div>
                        </div>
                    </div>
                ))}

            </div>

            {/* Date selector */}
            <div className="card mb-4">
                <div className="card-body">

                    <h5>Delivery Schedule</h5>

                    <label className="form-label">
                        Select Delivery Date
                    </label>

                    <select
                        className="form-select"
                        value={selectedDate}
                        onChange={event =>
                            setSelectedDate(event.target.value)
                        }
                    >
                        {availableDates.map(date => (
                            <option key={date} value={date}>
                                {date}
                            </option>
                        ))}
                    </select>

                </div>
            </div>

            {/* Delivery status cards */}
            <div className="row g-3 mb-4">

                <div className="col-md-4">
                    <div className="card shadow-sm">
                        <div className="card-body">
                            <h6>Scheduled Routes</h6>
                            <h3>{dateRoutes.length}</h3>
                        </div>
                    </div>
                </div>

                <div className="col-md-4">
                    <div className="card shadow-sm">
                        <div className="card-body">
                            <h6>Pending Deliveries</h6>
                            <h3>{pendingCount}</h3>
                        </div>
                    </div>
                </div>

                <div className="col-md-4">
                    <div className="card shadow-sm">
                        <div className="card-body">
                            <h6>Completed Deliveries</h6>
                            <h3>{completedCount}</h3>
                        </div>
                    </div>
                </div>

            </div>

            {/* Driver Capacity */}
            <div className="card mb-4">
                <div className="card-body">

                    <h5 className="mb-3">
                        Driver Capacity — {selectedDate}
                    </h5>

                    <div className="row g-3">
                        {drivers.map(driver => {
                            const count = dateDeliveries.filter(
                                delivery =>
                                    delivery.driverId === driver.driverId
                            ).length;

                            const maxStops = driver.maxStops || 20;

                            const percent = Math.min(
                                100,
                                Math.round(
                                    (count / maxStops) * 100
                                )
                            );

                            return (
                                <div
                                    key={driver.driverId}
                                    className="col-md-6"
                                >
                                    <div className="border rounded p-3">

                                        <div className="d-flex justify-content-between mb-2">
                                            <strong>
                                                {driver.driverName}
                                            </strong>

                                            <span>
                                                {count}/{maxStops} stops
                                            </span>
                                        </div>

                                        <div
                                            className="progress"
                                            style={{ height: "12px" }}
                                        >
                                            <div
                                                className={`progress-bar ${
                                                    count >= maxStops
                                                        ? "bg-danger"
                                                        : "bg-primary"
                                                }`}
                                                style={{
                                                    width: `${percent}%`
                                                }}
                                            />
                                        </div>

                                    </div>
                                </div>
                            );
                        })}
                    </div>

                </div>
            </div>

            {/* Route overview */}
            <div className="card">
                <div className="card-body">

                    <h5 className="mb-3">
                        Routes for {selectedDate}
                    </h5>

                    <div className="table-responsive">
                        <table className="table table-striped">

                            <thead>
                            <tr>
                                <th>Route</th>
                                <th>Driver</th>
                                <th>Stops</th>
                                <th>Date</th>
                            </tr>
                            </thead>

                            <tbody>
                            {dateRoutes.map(route => {

                                const stopCount = dateDeliveries.filter(
                                    delivery =>
                                        delivery.routeId === route.routeId
                                ).length;

                                return (
                                    <tr key={route.routeId}>
                                        <td>{route.routeName}</td>
                                        <td>
                                            {driverName(route.driverId)}
                                        </td>
                                        <td>{stopCount}</td>
                                        <td>{route.deliveryDate}</td>
                                    </tr>
                                );
                            })}
                            </tbody>

                        </table>
                    </div>

                </div>
            </div>

        </div>
    );
}

export default Dashboard;
