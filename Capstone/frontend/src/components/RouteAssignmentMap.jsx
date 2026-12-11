
import { useEffect, useState } from "react";
import {
    MapContainer,
    TileLayer,
    CircleMarker,
    Popup
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

const API_URL = "http://localhost:8080";

const DEFAULT_CENTER = [40.67, -111.89];

// Different colors for different drivers
const DRIVER_COLORS = [
    "#2563eb", // Blue
    "#16a34a", // Green
    "#9333ea", // Purple
    "#ea580c", // Orange
    "#0891b2"  // Cyan
];

function RouteAssignmentMap() {

    const [routes, setRoutes] = useState([]);
    const [drivers, setDrivers] = useState([]);
    const [centers, setCenters] = useState([]);
    const [clients, setClients] = useState([]);

    const [selectedDate, setSelectedDate] = useState("");
    const [assignments, setAssignments] = useState([]);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    // Load routes, drivers, clients, and driver centers
    useEffect(() => {

        let active = true;

        async function loadData() {
            setLoading(true);
            setError("");

            try {
                const endpoints = [
                    `${API_URL}/routes`,
                    `${API_URL}/drivers`,
                    `${API_URL}/clients`,
                    `${API_URL}/driver-centers`
                ];

                const responses = await Promise.all(
                    endpoints.map(url => fetch(url))
                );

                if (responses.some(response => !response.ok)) {
                    throw new Error("Failed to load assignment map data");
                }

                const [
                    routesData,
                    driversData,
                    clientsData,
                    centersData
                ] = await Promise.all(
                    responses.map(response => response.json())
                );

                if (!active) return;

                setRoutes(routesData);
                setDrivers(driversData);
                setClients(clientsData);
                setCenters(centersData);

                // Select the newest delivery date automatically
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
                if (active) setError(err.message);

            } finally {
                if (active) setLoading(false);
            }
        }

        loadData();

        return () => {
            active = false;
        };

    }, [refreshKey]);

    // Load delivery assignments for the selected date
    useEffect(() => {

        let active = true;

        async function loadAssignments() {

            setAssignments([]);

            if (!selectedDate) return;

            setLoading(true);
            setError("");

            try {

                // Find routes scheduled for this date
                const selectedRoutes = routes.filter(
                    route => route.deliveryDate === selectedDate
                );

                // Load stops for every route on this date
                const routeResults = await Promise.all(
                    selectedRoutes.map(async route => {

                        const response = await fetch(
                            `${API_URL}/routes/${route.routeId}/deliveries`
                        );

                        if (!response.ok) {
                            throw new Error(
                                `Failed to load route ${route.routeId}`
                            );
                        }

                        return {
                            route,
                            deliveries: await response.json()
                        };
                    })
                );

                // Associate each delivery with its client and route
                const deliveryRecords = routeResults.flatMap(
                    ({ route, deliveries }) =>
                        deliveries.map(delivery => ({
                            ...delivery,
                            route,
                            client: clients.find(
                                client =>
                                    client.clientId === delivery.clientId
                            )
                        }))
                );

                // Find the ZIP codes needed for the map
                const zipCodes = [
                    ...new Set(
                        deliveryRecords
                            .map(record =>
                                record.client?.clientZipCode?.trim()
                            )
                            .filter(Boolean)
                    )
                ];

                // Look up ZIP-center coordinates from Kotlin
                const zipResults = await Promise.all(
                    zipCodes.map(async zipCode => {

                        const response = await fetch(
                            `${API_URL}/zip-centers/${encodeURIComponent(zipCode)}`
                        );

                        // Some USPS ZIP codes don't have a Census ZCTA
                        if (response.status === 404) {
                            return [zipCode, null];
                        }

                        if (!response.ok) {
                            throw new Error(
                                `ZIP lookup failed for ${zipCode}`
                            );
                        }

                        return [zipCode, await response.json()];
                    })
                );

                const zipLookup = Object.fromEntries(zipResults);

                // Combine saved deliveries with ZIP coordinates
                const mappedAssignments = deliveryRecords.map(
                    record => ({
                        ...record,
                        zipCenter: record.client
                            ? zipLookup[
                                record.client.clientZipCode.trim()
                                ]
                            : null
                    })
                );

                if (active) {
                    setAssignments(mappedAssignments);
                }

            } catch (err) {
                if (active) setError(err.message);

            } finally {
                if (active) setLoading(false);
            }
        }

        loadAssignments();

        return () => {
            active = false;
        };

    }, [selectedDate, routes, clients, refreshKey]);

    // Find the driver's name
    function getDriverName(driverId) {
        const driver = drivers.find(
            item => item.driverId === driverId
        );

        return driver?.driverName || `Driver ${driverId}`;
    }

    // Assign a consistent color to each driver
    function getDriverColor(driverId) {
        const index = drivers.findIndex(
            driver => driver.driverId === driverId
        );

        return DRIVER_COLORS[
        (index < 0 ? 0 : index) % DRIVER_COLORS.length
            ];
    }

    // Combine deliveries sharing the same ZIP and driver
    // into a single marker with a delivery count
    const groups = Object.values(
        assignments.reduce((result, assignment) => {

            if (!assignment.zipCenter) return result;

            const key = [
                assignment.route.driverId,
                assignment.client.clientZipCode
            ].join("-");

            if (!result[key]) {
                result[key] = {
                    key,
                    driverId: assignment.route.driverId,
                    zipCode: assignment.client.clientZipCode,
                    latitude: assignment.zipCenter.latitude,
                    longitude: assignment.zipCenter.longitude,
                    deliveries: []
                };
            }

            result[key].deliveries.push(assignment);

            return result;

        }, {})
    );

    const unmappedCount = assignments.filter(
        assignment => !assignment.zipCenter
    ).length;

    const dates = [
        ...new Set(
            routes.map(route => route.deliveryDate)
        )
    ].sort().reverse();

    return (
        <div className="card mb-4">
            <div className="card-body">

                <h4>Automatic Delivery Assignment Map</h4>

                <p className="text-muted">
                    View saved deliveries by driver using
                    ZIP-code geographic reference points.
                </p>

                {/* Select delivery date */}
                <label className="form-label">
                    Delivery Date
                </label>

                <select
                    className="form-select mb-3"
                    value={selectedDate}
                    onChange={event =>
                        setSelectedDate(event.target.value)
                    }
                >
                    <option value="">Select a date</option>

                    {dates.map(date => (
                        <option key={date} value={date}>
                            {date}
                        </option>
                    ))}
                </select>

                {/* Refresh saved assignments */}
                <button
                    type="button"
                    className="btn btn-outline-primary mb-3"
                    onClick={() =>
                        setRefreshKey(previous => previous + 1)
                    }
                    disabled={loading}
                >
                    Refresh Map
                </button>

                {loading && (
                    <p>Loading delivery assignments...</p>
                )}

                {error && (
                    <div className="alert alert-danger">
                        {error}
                    </div>
                )}

                {/* Summary */}
                <div className="mb-3">
                    <strong>Scheduled Deliveries:</strong>{" "}
                    {assignments.length}
                    {" | "}
                    <strong>Mapped ZIP groups:</strong>{" "}
                    {groups.length}
                    {" | "}
                    <strong>Missing ZIP coordinates:</strong>{" "}
                    {unmappedCount}
                </div>

                {/* Legend */}
                <div className="mb-3">

                    <span className="me-3">
                        <span style={{ color: "#dc2626" }}>
                            ●
                        </span>{" "}
                        Driver center
                    </span>

                    {drivers.map(driver => (
                        <span
                            key={driver.driverId}
                            className="me-3"
                        >
                            <span
                                style={{
                                    color: getDriverColor(driver.driverId)
                                }}
                            >
                                ●
                            </span>{" "}
                            {driver.driverName}
                        </span>
                    ))}

                </div>

                {/* Interactive Leaflet map */}
                <MapContainer
                    center={DEFAULT_CENTER}
                    zoom={11}
                    scrollWheelZoom={true}
                    style={{
                        width: "100%",
                        height: "500px",
                        borderRadius: "8px"
                    }}
                >
                    <TileLayer
                        attribution="&copy; OpenStreetMap contributors"
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />

                    {/* Saved red driver-center pins */}
                    {centers.map(center => (
                        <CircleMarker
                            key={`center-${center.driverId}`}
                            center={[
                                center.latitude,
                                center.longitude
                            ]}
                            radius={12}
                            pathOptions={{
                                color: "#991b1b",
                                fillColor: "#dc2626",
                                fillOpacity: 1,
                                weight: 3
                            }}
                        >
                            <Popup>
                                <strong>
                                    {getDriverName(center.driverId)}
                                </strong>
                                <div>Driver Region Center</div>
                            </Popup>
                        </CircleMarker>
                    ))}

                    {/* Color-coded delivery ZIP markers */}
                    {groups.map(group => (
                        <CircleMarker
                            key={group.key}
                            center={[
                                group.latitude,
                                group.longitude
                            ]}
                            radius={
                                7 + Math.min(
                                    group.deliveries.length,
                                    10
                                )
                            }
                            pathOptions={{
                                color: getDriverColor(group.driverId),
                                fillColor: getDriverColor(group.driverId),
                                fillOpacity: 0.75,
                                weight: 2
                            }}
                        >
                            <Popup>
                                <strong>
                                    {getDriverName(group.driverId)}
                                </strong>

                                <div>ZIP: {group.zipCode}</div>

                                <div>
                                    Deliveries: {group.deliveries.length}
                                </div>

                                <hr />

                                {group.deliveries.map(assignment => (
                                    <div key={assignment.deliveryId}>
                                        {assignment.client?.clientName ??
                                            `Client ${assignment.clientId}`}
                                    </div>
                                ))}
                            </Popup>
                        </CircleMarker>
                    ))}

                </MapContainer>

                {/* Driver summaries */}
                <h5 className="mt-4">Delivery Assignments</h5>

                {drivers.map(driver => {

                    const driverAssignments = assignments.filter(
                        assignment =>
                            assignment.route.driverId === driver.driverId
                    );

                    return (
                        <div
                            key={driver.driverId}
                            className="mb-2"
                        >
                            <span
                                style={{
                                    color: getDriverColor(driver.driverId)
                                }}
                            >
                                ●
                            </span>{" "}

                            <strong>{driver.driverName}</strong>
                            {" — "}
                            {driverAssignments.length} deliveries
                        </div>
                    );
                })}

                <p className="small text-muted mt-3">
                    Delivery markers show ZIP-code reference
                    points, not exact street addresses.
                    This map visualizes saved assignments;
                    it does not recalculate or change them.
                </p>

            </div>
        </div>
    );
}

export default RouteAssignmentMap;
