
import { useEffect, useState } from "react";
import {
    MapContainer,
    TileLayer,
    Marker,
    Popup,
    useMapEvents
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Configure the default Leaflet marker icon for Vite
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

L.Icon.Default.mergeOptions({
    iconUrl: markerIcon,
    iconRetinaUrl: markerIcon2x,
    shadowUrl: markerShadow
});

// Starting location: Salt Lake Valley
const DEFAULT_CENTER = [40.67, -111.89];

// API URL
const DRIVER_CENTERS_API = "http://localhost:8080/driver-centers";


// Different icon colors for clients and driver centers
function makeIcon(color) {
    return L.divIcon({
        className: "",
        html: `
            <div style="
                width: 18px;
                height: 18px;
                background: ${color};
                border: 3px solid white;
                border-radius: 50%;
                box-shadow: 0 1px 6px #555;
            "></div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
    });
}

const clientIcon = makeIcon("#2563eb");
const driverIcon = makeIcon("#dc2626");

// Detect clicks anywhere on the map
function MapClickHandler({ onMapClick }) {
    useMapEvents({
        click(event) {
            onMapClick(event.latlng);
        }
    });

    return null;
}

function DriverMap({ clients = [] }) {

    // Drivers retrieved from Ktor
    const [drivers, setDrivers] = useState([]);

    // Currently selected driver
    const [selectedDriverId, setSelectedDriverId] = useState("");

    // Driver ID -> geographic center
    const [driverPins, setDriverPins] = useState({});

    const [error, setError] = useState("");


    // Load saved driver centers when the page opens
    useEffect(() => {
        async function loadDriverCenters() {
            try {
                const response = await fetch(DRIVER_CENTERS_API);

                if (!response.ok) {
                    throw new Error("Failed to load driver centers");
                }

                const centers = await response.json();

                const pins = {};

                centers.forEach(center => {
                    pins[String(center.driverId)] = {
                        latitude: center.latitude,
                        longitude: center.longitude
                    };
                });

                setDriverPins(pins);

            } catch (err) {
                setError(err.message);
            }
        }

        loadDriverCenters();
    }, []);

    // GET /drivers
    useEffect(() => {
        async function loadDrivers() {
            try {
                const response = await fetch(
                    "http://localhost:8080/drivers"
                );

                if (!response.ok) {
                    throw new Error("Failed to load drivers");
                }

                const data = await response.json();
                setDrivers(data);

            } catch (err) {
                setError(err.message);
            }
        }

        loadDrivers();
    }, []);

    // Only show clients with valid coordinates
    const mappedClients = clients.filter(client => {

        if (
            client.latitude == null ||
            client.longitude == null
        ) {
            return false;
        }

        const latitude = Number(client.latitude);
        const longitude = Number(client.longitude);

        return (
            Number.isFinite(latitude) &&
            Number.isFinite(longitude) &&
            latitude >= -90 &&
            latitude <= 90 &&
            longitude >= -180 &&
            longitude <= 180
        );
    });

    // Send driver-center coordinates to Ktor
    async function savePin(driverId, latitude, longitude) {
        const response = await fetch(
            `${DRIVER_CENTERS_API}/${driverId}`,
            {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    latitude,
                    longitude
                })
            }
        );

        if (!response.ok) {
            throw new Error(`Failed to save pin: ${response.status}`);
        }

        const saved = await response.json();

        setDriverPins(previous => ({
            ...previous,
            [String(driverId)]: {
                latitude: saved.latitude,
                longitude: saved.longitude
            }
        }));
    }

    // Place or move the selected driver's center
    // Place a pin and save it to SQLite
    async function handleMapClick(location) {
        if (!selectedDriverId) {
            return;
        }

        setError("");

        try {
            await savePin(
                selectedDriverId,
                location.lat,
                location.lng
            );
        } catch (err) {
            setError(err.message);
        }
    }

    // Update pin position after dragging
    async function handlePinDrag(driverId, event) {
        const location = event.target.getLatLng();

        setError("");

        try {
            await savePin(
                driverId,
                location.lat,
                location.lng
            );
        } catch (err) {
            setError(err.message);

            // Restore the old saved position if updating fails
            const previousPin = driverPins[driverId];

            if (previousPin) {
                event.target.setLatLng([
                    previousPin.latitude,
                    previousPin.longitude
                ]);
            }
        }
    }

    // Find a driver's name
    function getDriverName(driverId) {

        const driver = drivers.find(
            item => String(item.driverId) === String(driverId)
        );

        return driver?.driverName ?? `Driver ${driverId}`;
    }

    // Remove a temporary center pin
    async function removePin(driverId) {
        setError("");

        try {
            const response = await fetch(
                `${DRIVER_CENTERS_API}/${driverId}`,
                { method: "DELETE" }
            );

            if (!response.ok) {
                throw new Error("Failed to remove pin");
            }

            setDriverPins(previous => {
                const updated = { ...previous };
                delete updated[driverId];
                return updated;
            });

        } catch (err) {
            setError(err.message);
        }
    }

    return (
        <div className="card mb-4">
            <div className="card-body">

                <h4>Driver Center Map</h4>

                <p className="text-muted">
                    Select a driver and click on the map
                    to set the center of their delivery region.
                    Drag a red pin to adjust its position.
                </p>

                {error && (
                    <div className="alert alert-danger">
                        {error}
                    </div>
                )}

                {/* Driver selection */}
                <label
                    htmlFor="driver-center-select"
                    className="form-label"
                >
                    Select Driver
                </label>

                <select
                    id="driver-center-select"
                    className="form-select mb-3"
                    value={selectedDriverId}
                    onChange={event =>
                        setSelectedDriverId(event.target.value)
                    }
                >
                    <option value="">
                        Select a driver
                    </option>

                    {drivers.map(driver => (
                        <option
                            key={driver.driverId}
                            value={driver.driverId}
                        >
                            {driver.driverName}
                        </option>
                    ))}
                </select>

                {/* Map statistics */}
                <div className="mb-3">
                    <span className="me-3">
                        <strong>Mapped Clients:</strong>{" "}
                        {mappedClients.length}/{clients.length}
                    </span>

                    <span>
                        <strong>Driver Centers:</strong>{" "}
                        {Object.keys(driverPins).length}
                    </span>
                </div>

                <p className="small">
                    <span style={{ color: "#2563eb" }}>●</span>{" "}
                    Blue = Client
                    {" | "}
                    <span style={{ color: "#dc2626" }}>●</span>{" "}
                    Red = Driver Center
                </p>

                {/* Interactive map */}
                <MapContainer
                    center={DEFAULT_CENTER}
                    zoom={11}
                    scrollWheelZoom={true}
                    style={{
                        height: "500px",
                        width: "100%",
                        borderRadius: "8px"
                    }}
                >
                    <TileLayer
                        attribution="&copy; OpenStreetMap contributors"
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />

                    <MapClickHandler
                        onMapClick={handleMapClick}
                    />

                    {/* Client location markers */}
                    {mappedClients.map(client => (
                        <Marker
                            key={`client-${client.clientId}`}
                            position={[
                                Number(client.latitude),
                                Number(client.longitude)
                            ]}
                            icon={clientIcon}
                        >
                            <Popup>
                                <strong>
                                    {client.clientName}
                                </strong>

                                <div>{client.clientAddress}</div>

                                <div>
                                    {client.clientCity},{" "}
                                    {client.clientZipCode}
                                </div>
                            </Popup>
                        </Marker>
                    ))}

                    {/* Draggable driver-center pins */}
                    {Object.entries(driverPins).map(
                        ([driverId, pin]) => (
                            <Marker
                                key={`driver-${driverId}`}
                                position={[
                                    pin.latitude,
                                    pin.longitude
                                ]}
                                icon={driverIcon}
                                draggable={true}
                                eventHandlers={{
                                    dragend: event =>
                                        handlePinDrag(driverId, event)
                                }}
                            >
                                <Popup>
                                    <strong>
                                        Driver Center
                                    </strong>

                                    <div>
                                        {getDriverName(driverId)}
                                    </div>
                                </Popup>
                            </Marker>
                        )
                    )}
                </MapContainer>

                {/* Display driver-center coordinates */}
                <h5 className="mt-4">
                    Driver Centers
                </h5>

                {Object.keys(driverPins).length === 0 ? (
                    <p className="text-muted">
                        No driver centers placed yet.
                    </p>
                ) : (
                    <div className="list-group">

                        {Object.entries(driverPins).map(
                            ([driverId, pin]) => (
                                <div
                                    className="list-group-item"
                                    key={driverId}
                                >
                                    <div className="d-flex justify-content-between align-items-center">

                                        <strong>
                                            {getDriverName(driverId)}
                                        </strong>

                                        <button
                                            type="button"
                                            className="btn btn-outline-danger btn-sm"
                                            onClick={() =>
                                                removePin(driverId)
                                            }
                                        >
                                            Remove Pin
                                        </button>
                                    </div>

                                    <div className="small mt-2">
                                        Latitude:{" "}
                                        {pin.latitude.toFixed(6)}
                                    </div>

                                    <div className="small">
                                        Longitude:{" "}
                                        {pin.longitude.toFixed(6)}
                                    </div>
                                </div>
                            )
                        )}
                    </div>
                )}

                <p className="text-muted mt-3">
                    Driver centers are saved in SQLite.
                    They will remain after refreshing the page.
                </p>

            </div>
        </div>
    );
}

export default DriverMap;
