// Global variables
let mapBefore, mapAfter, mapSelection;
let matrixChart;
let transitionData, areaData;
let isLoading = false;
let currentLayerBefore = 'true-color';
let currentLayerAfter = 'true-color';
let layerControlsBefore = {};
let layerControlsAfter = {};
let selectedAreaBounds = null; // Store the bounds of selected area
let selectedAreaLayer = null; // Store the drawn layer
let selectionLayer = null; // Layer for area selection map
let drawnItems; // Feature group for drawn items
let classifiedOverlayBefore = null; // Overlay layer for classified view
let classifiedOverlayAfter = null; // Overlay layer for classified view
let selectedAreaPoints = []; // Store the lat/lng points of the selected area
let selectedAreaMarkers = []; // Store markers for selected area points

// Initialize the application
document.addEventListener('DOMContentLoaded', function() {
    initMaps();
    initCharts();
    loadData();
    setupEventListeners();
});

// Initialize Leaflet maps
function initMaps() {
    // Initialize selection map
    mapSelection = L.map('map-selection').setView([13.0827, 79.2707], 8); // Tirupati coordinates, zoomed out
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(mapSelection);

    // Initialize before map
    mapBefore = L.map('map-before').setView([13.0827, 79.2707], 10); // Tirupati coordinates
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(mapBefore);

    // Initialize after map
    mapAfter = L.map('map-after').setView([13.0827, 79.2707], 10);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(mapAfter);

    // Add click events for pixel probe
    mapBefore.on('click', function(e) {
        showPixelInfo(e.latlng, 'before');
    });
    mapAfter.on('click', function(e) {
        showPixelInfo(e.latlng, 'after');
    });

    // Note: Slider functionality removed as the element doesn't exist in HTML
    // Map split is handled by other means if needed

    // Initialize drawing controls for selection map
    initDrawingControls();

    // Set up drawing event listener for selection map
    mapSelection.on(L.Draw.Event.CREATED, function (e) {
        console.log('Draw event created:', e);
        handleAreaCreated(e, 'selection');
    });
}

// Update map split based on slider
function updateMapSplit(value) {
    const percentage = value / 100;
    document.getElementById('map-before').style.clipPath = `inset(0 ${100 - percentage * 100}% 0 0)`;
    document.getElementById('map-after').style.clipPath = `inset(0 0 0 ${percentage * 100}%)`;
}

// Initialize Chart.js charts
function initCharts() {
    // Initialize trend chart
    const trendCanvas = document.getElementById('trend-canvas');
    if (trendCanvas) {
        // Set fixed dimensions for the canvas
        trendCanvas.width = 600;
        trendCanvas.height = 400;

        trendChart = new Chart(trendCanvas, {
            type: 'bar',
            data: {
                labels: [],
                datasets: []
            },
            options: {
                responsive: false, // Disable responsive to use fixed size
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'top',
                    },
                    title: {
                        display: true,
                        text: 'Land Cover Net Changes (km²)'
                    }
                },
                scales: {
                    x: {
                        title: {
                            display: true,
                            text: 'Land Cover Class'
                        }
                    },
                    y: {
                        title: {
                            display: true,
                            text: 'Net Change (km²)'
                        },
                        beginAtZero: true
                    }
                }
            }
        });
    }

    // Transition Matrix - Create a simple table dynamically
    const container = document.getElementById('matrix-chart');
    if (container) {
        container.innerHTML = '';

        // Create table
        const table = document.createElement('table');
        table.className = 'transition-table';
        table.id = 'transition-table';

        // Define classes
        const classes = ['Water', 'Barren', 'Agriculture', 'Forest', 'Built-up'];

        // Create header row
        const headerRow = document.createElement('tr');
        headerRow.innerHTML = '<th>To \\ From</th>';
        classes.forEach(className => {
            const th = document.createElement('th');
            th.textContent = className;
            headerRow.appendChild(th);
        });
        table.appendChild(headerRow);

        // Create data rows with placeholder cells
        classes.forEach(fromClass => {
            const row = document.createElement('tr');
            const fromCell = document.createElement('th');
            fromCell.textContent = fromClass;
            row.appendChild(fromCell);

            classes.forEach(() => {
                const cell = document.createElement('td');
                cell.textContent = '-';
                cell.className = 'matrix-cell';
                row.appendChild(cell);
            });
            console.log('Adding row for class:', fromClass);

            table.appendChild(row);
        });

        container.appendChild(table);
    }
}

// Load data from backend
async function loadData() {
    try {
        console.log('Loading data from backend...');
        showLoading();

        // Get date values first
        const date1 = document.getElementById('date1').value;
        const date2 = document.getElementById('date2').value;

        // Load transition matrix
        console.log('Fetching transition matrix...');
        let transitionUrl = '/api/transition-matrix';
        transitionUrl += `?date1=${date1}&date2=${date2}`;
        if (selectedAreaBounds) {
            const sw = selectedAreaBounds.getSouthWest();
            const ne = selectedAreaBounds.getNorthEast();
            transitionUrl += `&minx=${sw.lng}&miny=${sw.lat}&maxx=${ne.lng}&maxy=${ne.lat}`;
        }
        const transitionResponse = await fetch(transitionUrl);
        if (!transitionResponse.ok) {
            throw new Error(`Transition matrix API failed: ${transitionResponse.status}`);
        }
        transitionData = await transitionResponse.json();
        console.log('Transition matrix data:', transitionData);
        updateTransitionMatrix(transitionData);
        updateTrendChart(transitionData);

        // Load area summary
        console.log('Fetching area summary...');
        let areaSummaryUrl = '/api/area-summary';
        areaSummaryUrl += `?date1=${date1}&date2=${date2}`;
        if (selectedAreaBounds) {
            const sw = selectedAreaBounds.getSouthWest();
            const ne = selectedAreaBounds.getNorthEast();
            areaSummaryUrl += `&minx=${sw.lng}&miny=${sw.lat}&maxx=${ne.lng}&maxy=${ne.lat}`;
        }
        const areaResponse = await fetch(areaSummaryUrl);
        if (!areaResponse.ok) {
            throw new Error(`Area summary API failed: ${areaResponse.status}`);
        }
        areaData = await areaResponse.json();
        console.log('Area summary data:', areaData);
        updateAreaCards(areaData);

        hideLoading();
        console.log('All data loaded successfully!');
    } catch (error) {
        console.error('Error loading data:', error);
        hideLoading();
        showToast('Failed to load dashboard data. Please refresh the page.', 'error');
    }
}

// Update transition matrix - create or update table
function updateTransitionMatrix(data) {
    const container = document.getElementById('transition-matrix');
    if (!container) {
        console.error('Matrix chart container not found');
        return;
    }

    // Find the table
    let table = container.querySelector('#transition-table');
    if (!table) {
        table = document.createElement('table');
        table.className = 'transition-table';
        table.id = 'transition-table';
        container.appendChild(table);
    }

    // Clear existing rows except header
    const rows = table.querySelectorAll('tr');
    for (let i = 1; i < rows.length; i++) {
        rows[i].remove();
    }

    // Ensure header row exists
    let headerRow = table.querySelector('tr');
    if (!headerRow) {
        headerRow = document.createElement('tr');
        headerRow.innerHTML = '<th>To \\ From</th>';
        data.classes.forEach(className => {
            const th = document.createElement('th');
            th.textContent = className;
            headerRow.appendChild(th);
        });
        table.appendChild(headerRow);
    }

    // Create data rows
    data.classes.forEach((fromClass, i) => {
        const row = document.createElement('tr');
        const fromCell = document.createElement('th');
        fromCell.textContent = fromClass;
        row.appendChild(fromCell);

        data.classes.forEach((toClass, j) => {
            const cell = document.createElement('td');
            const pixelCount = data.matrix[i][j];
            // Convert pixels to km² (30m x 30m = 900 m² = 0.0009 km² per pixel)
            const areaKm2 = (pixelCount * 0.0009).toFixed(1);
            cell.textContent = areaKm2;
            cell.className = 'matrix-cell';
            cell.setAttribute('data-value', pixelCount.toString());
            row.appendChild(cell);
        });

        table.appendChild(row);
    });
}

// Update area summary cards
function updateAreaCards(data) {
    const container = document.getElementById('cards-container');
    container.innerHTML = '';
    data.classes.forEach((className, index) => {
        const card = document.createElement('div');
        card.className = 'area-card';
        card.innerHTML = `
            <h4>${className}</h4>
            <p>${data.areas_km2[index].toFixed(1)}</p>
        `;
        container.appendChild(card);
    });
}

// Update trend chart
function updateTrendChart(data) {
    console.log('Updating trend chart with data:', data);

    const trendCanvas = document.getElementById('trend-canvas');
    if (!trendCanvas) {
        console.error('Trend canvas not found');
        return;
    }

    // Set fixed dimensions directly on canvas
    trendCanvas.width = 600;
    trendCanvas.height = 400;
    trendCanvas.style.width = '600px';
    trendCanvas.style.height = '400px';
    trendCanvas.style.maxWidth = '600px';
    trendCanvas.style.maxHeight = '400px';

    // Destroy existing chart if it exists
    if (trendChart && typeof trendChart.destroy === 'function') {
        trendChart.destroy();
        console.log('Destroyed existing trend chart');
    }

    // Use data from transition matrix to show net change for each class
    const classes = data.classes || ['Water', 'Barren', 'Agriculture', 'Forest', 'Built-up'];
    const matrix = data.matrix || [];
    const areas = data.areas_km2 || [0, 0, 0, 0, 0];

    // Calculate net change for each class from transition matrix
    // Net change = (sum of inflows) - (sum of outflows) for each class
    const netChanges = classes.map((className, classIndex) => {
        let inflows = 0;
        let outflows = 0;

        // Calculate inflows (transitions TO this class from other classes)
        matrix.forEach((row, fromIndex) => {
            if (fromIndex !== classIndex) {
                inflows += row[classIndex] || 0;
            }
        });

        // Calculate outflows (transitions FROM this class to other classes)
        matrix[classIndex].forEach((value, toIndex) => {
            if (toIndex !== classIndex) {
                outflows += value || 0;
            }
        });

        return inflows - outflows;
    });

    console.log('Calculated net changes:', netChanges);

    // Create a simple bar chart showing net changes
    const datasets = [{
        label: 'Net Change (km²)',
        data: netChanges,
        backgroundColor: netChanges.map(change =>
            change >= 0 ? 'rgba(34, 197, 94, 0.8)' : 'rgba(239, 68, 68, 0.8)'
        ),
        borderColor: netChanges.map(change =>
            change >= 0 ? 'rgba(34, 197, 94, 1)' : 'rgba(239, 68, 68, 1)'
        ),
        borderWidth: 1
    }];

    // Create new chart with fixed size
    trendChart = new Chart(trendCanvas, {
        type: 'bar',
        data: {
            labels: classes,
            datasets: datasets
        },
        options: {
            responsive: false, // Completely disable responsive behavior
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                },
                title: {
                    display: true,
                    text: 'Land Cover Net Changes from Transition Matrix (km²)'
                }
            },
            scales: {
                x: {
                    title: {
                        display: true,
                        text: 'Land Cover Class'
                    }
                },
                y: {
                    title: {
                        display: true,
                        text: 'Net Change (km²)'
                    },
                    beginAtZero: true
                }
            }
        }
    });

    console.log('Trend chart created successfully with fixed dimensions');
}

// Show pixel information modal
async function showPixelInfo(latlng, mapType) {
    // Check if a selected area exists and if the clicked point is within it
    if (selectedAreaBounds && !selectedAreaBounds.contains(latlng)) {
        showToast('Please select an area first or click within the selected region.', 'info');
        return;
    }

    const date1 = document.getElementById('date1').value;
    const date2 = document.getElementById('date2').value;

    console.log(`Pixel clicked on ${mapType} map at:`, latlng.lat, latlng.lng);

    try {
        showLoading();
        const response = await fetch(`/api/pixel-history?lat=${latlng.lat}&lng=${latlng.lng}&date1=${date1}&date2=${date2}`);
        if (!response.ok) {
            throw new Error(`Pixel history API failed: ${response.status}`);
        }
        const data = await response.json();
        console.log('Pixel history data:', data);

        const modal = document.getElementById('pixel-modal');
        const closeBtn = modal.querySelector('.close');
        const infoDiv = document.getElementById('pixel-info');

        infoDiv.innerHTML = `
            <p><strong>Location:</strong> ${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}</p>
            <p><strong>${date1}:</strong> ${data.date1_class}</p>
            <p><strong>${date2}:</strong> ${data.date2_class}</p>
            <p><strong>AI Confidence:</strong> ${(data.confidence * 100).toFixed(1)}%</p>
        `;

        // Attach close event listener directly to the close button
        const closeHandler = function(e) {
            e.preventDefault();
            e.stopPropagation();
            modal.style.display = 'none';
            console.log('Modal closed via close button');
            closeBtn.removeEventListener('click', closeHandler);
        };
        closeBtn.addEventListener('click', closeHandler);

        modal.style.display = 'block';
        hideLoading();
    } catch (error) {
        console.error('Error fetching pixel history:', error);
        hideLoading();
        showToast('Failed to load pixel information. Please try again.', 'error');
    }
}

// Setup event listeners
function setupEventListeners() {
    // Close modal when clicking outside (close button is handled in showPixelInfo)
    document.addEventListener('click', function(event) {
        const modal = document.getElementById('pixel-modal');
        if (event.target === modal) {
            modal.style.display = 'none';
            console.log('Modal closed via outside click');
        }
    });

    // Layer toggle buttons
    document.getElementById('true-color-btn').addEventListener('click', () => toggleLayer('true-color'));
    document.getElementById('classified-btn').addEventListener('click', () => toggleLayer('classified'));
    document.getElementById('heatmap-btn').addEventListener('click', () => toggleLayer('heatmap'));

    // Date change listeners
    document.getElementById('date1').addEventListener('change', loadData);
    document.getElementById('date2').addEventListener('change', loadData);

    // Search functionality
    const searchBtn = document.getElementById('search-btn');
    const searchInput = document.getElementById('search');

    if (searchBtn) {
        searchBtn.addEventListener('click', function(e) {
            console.log('Search button clicked');
            performSearch();
        });
        console.log('Search button event listener attached');
    } else {
        console.error('Search button not found');
    }

    if (searchInput) {
        searchInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                console.log('Enter key pressed in search input');
                performSearch();
            }
        });
        console.log('Search input Enter key event listener attached');
    } else {
        console.error('Search input not found');
    }

    // Select area button
    document.getElementById('select-area-btn').addEventListener('click', toggleAreaSelection);

    // Download buttons
    document.getElementById('download-csv').addEventListener('click', downloadCSV);
    document.getElementById('download-geotiff').addEventListener('click', downloadGeoTIFF);

    // Refresh matrix button
    document.getElementById('refresh-matrix-btn').addEventListener('click', loadData);
}

// Toggle map layers
function toggleLayer(layerType) {
    // Remove active class from all buttons
    document.querySelectorAll('#layer-toggles button').forEach(btn => btn.classList.remove('active'));
    // Add active class to clicked button
    document.getElementById(`${layerType}-btn`).classList.add('active');

    // Apply layer changes to both maps
    applyLayerToMap(mapBefore, layerType, 'before');
    applyLayerToMap(mapAfter, layerType, 'after');

    console.log('Toggling to layer:', layerType);
}

// Apply layer effect to a specific map
function applyLayerToMap(map, layerType, mapId) {
    const mapContainer = document.getElementById(`map-${mapId}`);

    // Remove existing layer effects
    mapContainer.classList.remove('layer-true-color', 'layer-classified', 'layer-heatmap');

    // Apply new layer effect
    mapContainer.classList.add(`layer-${layerType}`);

    // Handle overlay layers for classified view
    if (layerType === 'classified') {
        // Create a visible overlay that covers the entire world to ensure it's always visible
        const overlay = L.rectangle([[-90, -180], [90, 180]], {
            color: 'rgba(0, 255, 0, 0.3)', // Green overlay for classified
            weight: 0,
            fillOpacity: 0.3,
            interactive: false,
            className: 'classified-overlay'
        });

        if (mapId === 'before') {
            if (classifiedOverlayBefore) {
                map.removeLayer(classifiedOverlayBefore);
            }
            classifiedOverlayBefore = overlay;
            overlay.addTo(map);
            overlay.bringToFront();
            console.log('Added classified overlay to before map');
        } else if (mapId === 'after') {
            if (classifiedOverlayAfter) {
                map.removeLayer(classifiedOverlayAfter);
            }
            classifiedOverlayAfter = overlay;
            overlay.addTo(map);
            overlay.bringToFront();
            console.log('Added classified overlay to after map');
        }
    } else {
        // Remove classified overlays for other layer types
        if (mapId === 'before' && classifiedOverlayBefore) {
            map.removeLayer(classifiedOverlayBefore);
            classifiedOverlayBefore = null;
            console.log('Removed classified overlay from before map');
        } else if (mapId === 'after' && classifiedOverlayAfter) {
            map.removeLayer(classifiedOverlayAfter);
            classifiedOverlayAfter = null;
            console.log('Removed classified overlay from after map');
        }
    }

    // Apply visual effects using CSS filters on the map container
    switch(layerType) {
        case 'true-color':
            // Natural colors - remove any filters
            mapContainer.style.filter = 'none';
            // Also remove any background color that might interfere
            mapContainer.style.backgroundColor = 'transparent';
            break;
        case 'classified':
            // Apply visible classified effect along with overlay
            mapContainer.style.filter = 'hue-rotate(120deg) saturate(1.8) brightness(1.1) contrast(1.2)';
            break;
        case 'heatmap':
            // Apply strong heatmap effect using multiple CSS filters
            mapContainer.style.filter = 'sepia(1) hue-rotate(15deg) saturate(4) brightness(1.3) contrast(1.2)';
            // Add a subtle red tint
            mapContainer.style.backgroundColor = 'rgba(255, 0, 0, 0.05)';
            break;
    }
}

// Perform search
async function performSearch() {
    const searchInput = document.getElementById('search');
    console.log('Search input element:', searchInput);

    const query = searchInput.value.trim();
    console.log('Search query:', query);

    if (!query) {
        showToast('Please enter a location to search', 'info');
        return;
    }

    console.log('Searching for:', query);
    showLoading();

    try {
        // Try to parse as coordinates first (lat,lng format)
        const coordMatch = query.match(/^(-?\d+\.?\d*),\s*(-?\d+\.?\d*)$/);
        let lat, lng;

        if (coordMatch) {
            // Direct coordinates
            lat = parseFloat(coordMatch[1]);
            lng = parseFloat(coordMatch[2]);

            // Validate coordinate ranges
            if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
                throw new Error('Invalid coordinates');
            }
        } else {
            // Use Nominatim geocoding API
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1&countrycodes=IN`);
            if (!response.ok) {
                throw new Error('Geocoding service unavailable');
            }

            const data = await response.json();
            if (data.length === 0) {
                throw new Error('Location not found');
            }

            lat = parseFloat(data[0].lat);
            lng = parseFloat(data[0].lon);
        }

        console.log('About to center maps on:', lat, lng);
        console.log('mapBefore object:', mapBefore);
        console.log('mapAfter object:', mapAfter);

        // Center all maps on the found location
        mapSelection.setView([lat, lng], 13);
        console.log('mapSelection centered successfully');

        mapBefore.setView([lat, lng], 13);
        console.log('mapBefore centered successfully');

        mapAfter.setView([lat, lng], 13);
        console.log('mapAfter centered successfully');

        // Add a temporary marker to show the searched location on all maps
        let markerSelection, marker, marker2;
        try {
            if (mapSelection) {
                markerSelection = L.marker([lat, lng]).addTo(mapSelection);
                console.log('Marker added to mapSelection');
            }
            if (mapBefore) {
                marker = L.marker([lat, lng]).addTo(mapBefore);
                console.log('Marker added to mapBefore');
            }
            if (mapAfter) {
                marker2 = L.marker([lat, lng]).addTo(mapAfter);
                console.log('Marker added to mapAfter');
            }

            // Remove markers after 5 seconds
            setTimeout(() => {
                if (markerSelection && mapSelection && mapSelection.hasLayer(markerSelection)) {
                    mapSelection.removeLayer(markerSelection);
                    console.log('Marker removed from mapSelection');
                }
                if (marker && mapBefore && mapBefore.hasLayer(marker)) {
                    mapBefore.removeLayer(marker);
                    console.log('Marker removed from mapBefore');
                }
                if (marker2 && mapAfter && mapAfter.hasLayer(marker2)) {
                    mapAfter.removeLayer(marker2);
                    console.log('Marker removed from mapAfter');
                }
            }, 5000);
        } catch (markerError) {
            console.error('Error adding markers:', markerError);
        }

        // Set selected area bounds for a region around the searched location
        // Create a bounding box around the location (approximately 10km x 10km)
        const latOffset = 0.09; // ~10km in latitude
        const lngOffset = 0.09 / Math.cos(lat * Math.PI / 180); // ~10km in longitude, adjusted for latitude

        selectedAreaBounds = L.latLngBounds(
            [lat - latOffset, lng - lngOffset],
            [lat + latOffset, lng + lngOffset]
        );

        // Add a visual rectangle to show the selected area
        if (selectedAreaLayer) {
            mapBefore.removeLayer(selectedAreaLayer);
            mapAfter.removeLayer(selectedAreaLayer);
        }

        selectedAreaLayer = L.rectangle(selectedAreaBounds, {
            color: '#ff7800',
            weight: 2,
            fillOpacity: 0.1
        });

        selectedAreaLayer.addTo(mapBefore);
        selectedAreaLayer.addTo(mapAfter);

        console.log(`Maps centered on: ${lat}, ${lng}`);
        showToast(`Selected area around: ${query}. You can now analyze points within this region.`, 'success');

    } catch (error) {
        console.error('Search error:', error);
        if (error.message === 'Location not found') {
            showToast('Location not found. Try a different search term or use coordinates (lat,lng)', 'error');
        } else if (error.message === 'Invalid coordinates') {
            showToast('Invalid coordinates. Use format: latitude,longitude (e.g., 13.0827,79.2707)', 'error');
        } else {
            showToast('Search failed. Please try again.', 'error');
        }
    } finally {
        hideLoading();
    }
}

// Download CSV
async function downloadCSV() {
    try {
        const date1 = document.getElementById('date1').value;
        const date2 = document.getElementById('date2').value;
        let requestUrl = `/api/download/csv?date1=${date1}&date2=${date2}`;

        if (selectedAreaBounds) {
            const sw = selectedAreaBounds.getSouthWest();
            const ne = selectedAreaBounds.getNorthEast();
            requestUrl += `&minx=${sw.lng}&miny=${sw.lat}&maxx=${ne.lng}&maxy=${ne.lat}`;
        }

        const response = await fetch(requestUrl);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'transition_matrix.csv';
        a.click();
        window.URL.revokeObjectURL(url);
    } catch (error) {
        console.error('Error downloading CSV:', error);
    }
}

// Download GeoTIFF
async function downloadGeoTIFF() {
    try {
        const response = await fetch('/api/download/geotiff');
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'lulc_change.tif';
        a.click();
        window.URL.revokeObjectURL(url);
    } catch (error) {
        console.error('Error downloading GeoTIFF:', error);
    }
}

// Note: updateSliderValue function removed as slider element doesn't exist in HTML

// Show loading state
function showLoading() {
    isLoading = true;
    document.body.classList.add('loading');
}

// Hide loading state
function hideLoading() {
    isLoading = false;
    document.body.classList.remove('loading');
}

// Initialize drawing controls
function initDrawingControls() {
    // Create a feature group for drawn items
    drawnItems = new L.FeatureGroup();
    mapSelection.addLayer(drawnItems);

    // Create drawing control options for selection map
    const drawOptions = {
        position: 'topleft',
        draw: {
            polygon: {
                allowIntersection: false,
                showArea: true,
                finishOn: 'dblclick',
                drawError: {
                    color: '#e1e100',
                    message: '<strong>Error:</strong> Shape edges cannot cross!'
                },
                shapeOptions: {
                    color: '#ff7800',
                    weight: 2,
                    fillOpacity: 0.1
                }
            },
            rectangle: {
                shapeOptions: {
                    color: '#ff7800',
                    weight: 2,
                    fillOpacity: 0.1
                }
            },
            circle: false,
            circlemarker: false,
            marker: false,
            polyline: false
        },
        edit: {
            featureGroup: drawnItems,
            remove: true
        }
    };

    // Store drawing control for selection map
    layerControlsBefore = new L.Control.Draw(drawOptions);
}

// Toggle area selection mode
function toggleAreaSelection() {
    console.log('toggleAreaSelection called');
    const btn = document.getElementById('select-area-btn');
    console.log('Button element:', btn);
    const isActive = btn.classList.contains('active');
    console.log('Is active:', isActive);

    if (isActive) {
        // Deactivate area selection
        console.log('Deactivating area selection');
        btn.classList.remove('active');
        btn.textContent = 'Select Area';

        // Remove drawing controls from selection map
        if (mapSelection && layerControlsBefore) {
            console.log('Removing drawing controls from mapSelection');
            mapSelection.removeControl(layerControlsBefore);
        } else {
            console.error('mapSelection or layerControlsBefore not available for removal');
        }

        showToast('Area selection disabled', 'info');
    } else {
        // Activate area selection
        console.log('Activating area selection');
        btn.classList.add('active');
        btn.textContent = 'Cancel Selection';

        // Add drawing controls to selection map
        if (mapSelection && layerControlsBefore) {
            console.log('Adding drawing controls to mapSelection');
            mapSelection.addControl(layerControlsBefore);
            mapSelection.invalidateSize();
        } else {
            console.error('mapSelection or layerControlsBefore not available for addition');
        }

        // Event listener is already set up in initMaps, no need to add it again
        showToast('Click and drag to draw a rectangle or polygon on the selection map', 'info');
    }
}

// Handle when a shape is created on the map
function handleAreaCreated(e, mapType) {
    const layer = e.layer;
    const bounds = layer.getBounds();

    // Store the selected area bounds
    selectedAreaBounds = bounds;

    // Extract latitude and longitude points from the selected area
    selectedAreaPoints = [];
    if (layer instanceof L.Rectangle) {
        // For rectangle, get the four corner points
        const ne = bounds.getNorthEast();
        const nw = bounds.getNorthWest();
        const sw = bounds.getSouthWest();
        const se = bounds.getSouthEast();
        selectedAreaPoints = [
            { lat: ne.lat, lng: ne.lng },
            { lat: nw.lat, lng: nw.lng },
            { lat: sw.lat, lng: sw.lng },
            { lat: se.lat, lng: se.lng }
        ];
    } else if (layer instanceof L.Polygon) {
        // For polygon, get all vertices
        const latlngs = layer.getLatLngs()[0]; // Get the first ring (outer boundary)
        selectedAreaPoints = latlngs.map(latlng => ({
            lat: latlng.lat,
            lng: latlng.lng
        }));
    }

    // Print the points to console
    console.log('Selected Area Points:', selectedAreaPoints);

    // Clear any existing markers
    selectedAreaMarkers.forEach(marker => {
        mapBefore.removeLayer(marker);
        mapAfter.removeLayer(marker);
    });
    selectedAreaMarkers = [];

    // Add markers for each point on both maps
    selectedAreaPoints.forEach((point, index) => {
        // Create marker for before map
        const markerBefore = L.marker([point.lat, point.lng], {
            icon: L.divIcon({
                className: 'selected-point-marker',
                html: `<div style="background-color: #ff7800; color: white; border-radius: 50%; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: bold;">${index + 1}</div>`,
                iconSize: [20, 20],
                iconAnchor: [10, 10]
            })
        }).addTo(mapBefore);

        // Create marker for after map
        const markerAfter = L.marker([point.lat, point.lng], {
            icon: L.divIcon({
                className: 'selected-point-marker',
                html: `<div style="background-color: #ff7800; color: white; border-radius: 50%; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: bold;">${index + 1}</div>`,
                iconSize: [20, 20],
                iconAnchor: [10, 10]
            })
        }).addTo(mapAfter);

        selectedAreaMarkers.push(markerBefore, markerAfter);
    });

    // Remove any existing selection layer
    if (selectedAreaLayer) {
        try {
            if (mapBefore && mapBefore.hasLayer && mapBefore.hasLayer(selectedAreaLayer)) {
                mapBefore.removeLayer(selectedAreaLayer);
            }
            if (mapAfter && mapAfter.hasLayer && mapAfter.hasLayer(selectedAreaLayer)) {
                mapAfter.removeLayer(selectedAreaLayer);
            }
            if (mapSelection && mapSelection.hasLayer && mapSelection.hasLayer(selectedAreaLayer)) {
                mapSelection.removeLayer(selectedAreaLayer);
            }
            if (drawnItems && drawnItems.hasLayer && drawnItems.hasLayer(selectedAreaLayer)) {
                drawnItems.removeLayer(selectedAreaLayer);
            }
        } catch (error) {
            console.warn('Error removing existing selection layer:', error);
        }
    }

    // Create a new selection layer with the drawn shape
    selectedAreaLayer = layer;
    selectedAreaLayer.setStyle({
        color: '#ff7800',
        weight: 3,
        fillOpacity: 0.1
    });

    // Add the selection layer to the drawn items feature group and all maps
    drawnItems.addLayer(selectedAreaLayer);
    selectedAreaLayer.addTo(mapBefore);
    selectedAreaLayer.addTo(mapAfter);

    // Calculate approximate area
    let areaKm2;
    if (layer instanceof L.Rectangle) {
        // For rectangle, calculate area
        const latDiff = bounds.getNorth() - bounds.getSouth();
        const lngDiff = bounds.getEast() - bounds.getWest();
        areaKm2 = (latDiff * lngDiff * 111 * 111 * Math.cos((bounds.getNorth() + bounds.getSouth()) / 2 * Math.PI / 180)).toFixed(2);
    } else if (layer instanceof L.Polygon) {
        // For polygon, use a simple approximation
        const bbox = bounds;
        const latDiff = bbox.getNorth() - bbox.getSouth();
        const lngDiff = bbox.getEast() - bbox.getWest();
        areaKm2 = (latDiff * lngDiff * 111 * 111 * Math.cos((bbox.getNorth() + bbox.getSouth()) / 2 * Math.PI / 180) * 0.7).toFixed(2); // Rough approximation
    }

    showToast(`Area selected: ~${areaKm2} km². You can now analyze points within this region.`, 'success');

    // Automatically disable drawing mode after selection
    toggleAreaSelection();

    // Reload data for the new area
    loadData();
}

// Show toast notification
function showToast(message, type = 'info') {
    // Create toast element
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;

    // Add to body
    document.body.appendChild(toast);

    // Show toast
    setTimeout(() => toast.classList.add('show'), 100);

    // Hide and remove toast
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => document.body.removeChild(toast), 300);
    }, 3000);
}
