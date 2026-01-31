import pandas as pd
import numpy as np
import json
import os
from io import BytesIO
import geopandas as gpd
import ee
from ee import batch

# Initialize Earth Engine
ee.Initialize()

# Default region of interest: Tirupati district approximate bounds
# This will be overridden by user-selected areas
default_bounds = ee.Geometry.Rectangle([78.5, 12.5, 80.5, 14.0])  # [minLng, minLat, maxLng, maxLat]

# LULC classes
CLASSES = ['Water', 'Barren', 'Agriculture', 'Forest', 'Built-up']
NUM_CLASSES = len(CLASSES)

def get_classified_image(date_start, date_end, bounds=None):
    """
    Get classified LULC image for a given date range using Landsat and NDVI-based classification.
    """
    region_bounds = bounds if bounds is not None else default_bounds

    # Get Landsat 8 collection (using Collection 2)
    collection = ee.ImageCollection('LANDSAT/LC08/C02/T1_TOA') \
        .filterBounds(region_bounds) \
        .filterDate(date_start, date_end) \
        .filter(ee.Filter.lt('CLOUD_COVER', 20)) \
        .median()

    # Calculate NDVI
    ndvi = collection.normalizedDifference(['B5', 'B4']).rename('NDVI')

    # Calculate NDBI (Normalized Difference Built-up Index)
    ndbi = collection.normalizedDifference(['B6', 'B5']).rename('NDBI')

    # Simple classification based on NDVI and NDBI
    # 0: Water (NDVI < 0)
    # 1: Barren (0 <= NDVI < 0.1 and NDBI < 0)
    # 2: Agriculture (0.1 <= NDVI < 0.3)
    # 3: Forest (NDVI >= 0.3)
    # 4: Built-up (NDBI >= 0 and NDVI < 0.3)

    classified = ee.Image(0) \
        .where(ndvi.lt(0), 0) \
        .where(ndvi.gte(0).And(ndvi.lt(0.1)).And(ndbi.lt(0)), 1) \
        .where(ndvi.gte(0.1).And(ndvi.lt(0.3)), 2) \
        .where(ndvi.gte(0.3), 3) \
        .where(ndbi.gte(0).And(ndvi.lt(0.3)), 4) \
        .clip(region_bounds) \
        .rename('classification')

    return classified

def get_transition_matrix(date1_start, date1_end, date2_start, date2_end, bounds=None):
    """
    Compute transition matrix between two time periods.
    """
    try:
        ee.Initialize()
    except Exception as e:
        raise Exception(f"GEE authentication failed: {str(e)}. Please set up GEE authentication.")
    try:
        region_bounds = bounds if bounds is not None else default_bounds
        img1 = get_classified_image(date1_start, date1_end, region_bounds)
        img2 = get_classified_image(date2_start, date2_end, region_bounds)

        # Create transition image (from * NUM_CLASSES + to)
        transition = img1.multiply(NUM_CLASSES).add(img2)

        # Compute histogram
        hist = transition.reduceRegion(
            reducer=ee.Reducer.frequencyHistogram(),
            geometry=region_bounds,
            scale=30,
            maxPixels=1e9
        ).get('classification')

        # Convert to matrix
        matrix = np.zeros((NUM_CLASSES, NUM_CLASSES), dtype=int)
        hist_dict = hist.getInfo()
        for key, count in hist_dict.items():
            from_class = int(int(key) / NUM_CLASSES)
            to_class = int(key) % NUM_CLASSES
            matrix[from_class, to_class] = int(count)

        return {
            'classes': CLASSES,
            'matrix': matrix.tolist()
        }
    except Exception as e:
        raise Exception(f"Error computing transition matrix: {str(e)}")

# Real functions for GEE integration

def get_transition_matrix_data(date1_start='2020-01-01', date1_end='2020-12-31', date2_start='2024-01-01', date2_end='2024-12-31', bounds=None):
    """
    Get transition matrix data using real GEE data, fallback to CSV if GEE fails.
    """
    try:
        region_bounds = None
        if bounds:
            if isinstance(bounds, (list, tuple)) and len(bounds) == 4:
                region_bounds = ee.Geometry.Rectangle([float(x) for x in bounds])
            else:
                region_bounds = bounds
        return get_transition_matrix(date1_start, date1_end, date2_start, date2_end, region_bounds)
    except Exception as e:
        print(f"GEE failed, falling back to CSV: {str(e)}")
        return get_transition_matrix_from_csv()

# Alias for backward compatibility
get_mock_transition_matrix = get_transition_matrix_data

def get_transition_matrix_from_csv(csv_path='transition_matrix.csv'):
    """
    Read transition matrix data from CSV file.
    """
    try:
        df = pd.read_csv(csv_path, index_col=0)
        classes = list(df.index)
        matrix = df.values.tolist()
        return {
            'classes': classes,
            'matrix': matrix
        }
    except Exception as e:
        raise Exception(f"Error reading transition matrix from CSV: {str(e)}")

def update_transition_matrix_csv(matrix_data, csv_path='transition_matrix.csv'):
    """
    Update the transition matrix CSV file with new data.
    """
    try:
        classes = matrix_data['classes']
        matrix = matrix_data['matrix']
        df = pd.DataFrame(matrix, index=classes, columns=classes)
        df.to_csv(csv_path)
    except Exception as e:
        raise Exception(f"Error updating transition matrix CSV: {str(e)}")

def get_area_summary(date1_start='2020-01-01', date1_end='2020-12-31', date2_start='2024-01-01', date2_end='2024-12-31', bounds=None):
    """
    Get area summary for a given timeline using real GEE data.
    """
    classes = ['Forest', 'Water', 'Built-up', 'Agriculture', 'Barren']

    # Calculate areas from transition matrix data
    transition_data = get_transition_matrix_data(date1_start, date1_end, date2_start, date2_end, bounds)
    matrix = np.array(transition_data['matrix'])

    # Sum each row to get total pixels for each class in the "from" timeline
    # This gives us the area for each class
    pixel_counts = np.sum(matrix, axis=1)  # Sum across columns for each row

    # Convert pixels to km² (assuming 30m x 30m pixels = 900 m² = 0.0009 km² per pixel)
    pixel_area_km2 = 0.0009
    areas_km2 = (pixel_counts * pixel_area_km2).tolist()

    return {
        'classes': classes,
        'areas_km2': areas_km2
    }

# Alias for backward compatibility
get_mock_area_summary = get_area_summary



def get_pixel_history(lat, lng, date1_start, date1_end, date2_start, date2_end, bounds=None):
    """
    Get pixel history for specific coordinates using real GEE data.
    """
    try:
        point = ee.Geometry.Point([lng, lat])
        region_bounds = bounds if bounds is not None else default_bounds

        img1 = get_classified_image(date1_start, date1_end, region_bounds)
        img2 = get_classified_image(date2_start, date2_end, region_bounds)

        class1 = img1.sample(point, 30).first().get('classification').getInfo()
        class2 = img2.sample(point, 30).first().get('classification').getInfo()

        # For confidence, use a simple heuristic based on NDVI values
        collection1 = ee.ImageCollection('LANDSAT/LC08/C02/T1_TOA') \
            .filterBounds(point) \
            .filterDate(date1_start, date1_end) \
            .filter(ee.Filter.lt('CLOUD_COVER', 20)) \
            .median()
        ndvi1 = collection1.normalizedDifference(['B5', 'B4']).sample(point, 30).first().get('nd').getInfo()

        confidence = min(0.98, max(0.5, abs(ndvi1)))  # Simple confidence based on NDVI magnitude

        return {
            'date1_class': CLASSES[int(class1)],
            'date2_class': CLASSES[int(class2)],
            'confidence': round(confidence, 2),
            'lat': lat,
            'lng': lng
        }
    except Exception as e:
        raise Exception(f"Error fetching pixel history: {str(e)}")

# Alias for backward compatibility
get_mock_pixel_history = get_pixel_history

def generate_csv(transition_matrix):
    classes = transition_matrix['classes']
    matrix = transition_matrix['matrix']

    df = pd.DataFrame(matrix, index=classes, columns=classes)
    file_path = os.path.join(os.path.dirname(__file__), 'transition_matrix.csv')
    df.to_csv(file_path)
    return file_path

def generate_mock_geotiff():
    # Create a mock GeoTIFF file (in reality, this would be from GEE)
    # For now, just create a dummy file
    file_path = 'mock_geotiff.tif'
    with open(file_path, 'wb') as f:
        f.write(b'Mock GeoTIFF data')
    return file_path

def get_lat_long_from_selected_area(zip_path):
    import zipfile
    import tempfile
    with tempfile.TemporaryDirectory() as tmpdir:
        with zipfile.ZipFile(zip_path, 'r') as zip_ref:
            zip_ref.extractall(tmpdir)
        shp_file = None
        for file in os.listdir(tmpdir):
            if file.endswith('.shp'):
                shp_file = os.path.join(tmpdir, file)
                break
        if shp_file:
            gdf = gpd.read_file(shp_file)
            bounds = gdf.total_bounds  # minx, miny, maxx, maxy
            return bounds
    return None

def calculate_areas_for_timelines(area_map_2020, area_map_2024):
    classes = ['Forest', 'Water', 'Built-up', 'Agriculture', 'Barren']
    pixel_area_km2 = 0.0009  # 30m x 30m = 900 m2 = 0.0009 km2
    areas_2020 = {}
    for i, cls in enumerate(classes):
        count = np.sum(area_map_2020 == i)
        areas_2020[cls] = count * pixel_area_km2
    areas_2024 = {}
    for i, cls in enumerate(classes):
        count = np.sum(area_map_2024 == i)
        areas_2024[cls] = count * pixel_area_km2
    return areas_2020, areas_2024

def prepare_model_input(image_data):
    import torch
    tensor = torch.from_numpy(image_data).permute(2,0,1).unsqueeze(0).float() / 255.0
    return tensor

def get_model_predictions(image_tensor, date1_start='2020-01-01', date1_end='2020-12-31', date2_start='2024-01-01', date2_end='2024-12-31'):
    from model import load_pretrained_model, get_confidence, predict_hotspots, predict_area_change, generate_transition_matrix, predict_class_change_likelihood, CLASSES
    model = load_pretrained_model()
    predicted, confidence = get_confidence(model, image_tensor)

    # Use real GEE data for transition matrix
    transition_data = get_transition_matrix_data(date1_start, date1_end, date2_start, date2_end)
    transition_matrix = np.array(transition_data['matrix'])
    hotspots = predict_hotspots(transition_matrix)

    # Calculate areas from real transition matrix
    pixel_counts_2020 = np.sum(transition_matrix, axis=1)  # Sum across columns for each row (from 2020)
    pixel_counts_2024 = np.sum(transition_matrix, axis=0)  # Sum across rows for each column (to 2024)
    pixel_area_km2 = 0.0009
    areas_2020 = {cls: pixel_counts_2020[i] * pixel_area_km2 for i, cls in enumerate(CLASSES)}
    areas_2024 = {cls: pixel_counts_2024[i] * pixel_area_km2 for i, cls in enumerate(CLASSES)}
    area_change = predict_area_change(list(areas_2020.values()), list(areas_2024.values()))
    likelihood = predict_class_change_likelihood(model, image_tensor)
    return {
        'hotspots': hotspots.tolist(),
        'area_change': area_change,
        'transition_matrix': transition_matrix.tolist(),
        'likelihood': likelihood
    }
