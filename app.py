from flask import Flask, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
import os
import numpy as np
from gee_utils import (
    get_transition_matrix_data,
    get_area_summary,
    get_pixel_history,
    generate_csv,
    generate_mock_geotiff,
    prepare_model_input,
    get_model_predictions,
    calculate_areas_for_timelines,
    get_lat_long_from_selected_area,
    get_transition_matrix_from_csv,
    update_transition_matrix_csv
)

app = Flask(__name__, static_folder='.')
CORS(app)  # Enable CORS for all routes

@app.route('/')
def index():
    return send_file('index.html')

@app.route('/styles.css')
def styles():
    return send_file('styles.css')

@app.route('/script.js')
def script():
    return send_file('script.js')

@app.route('/api/transition-matrix')
def transition_matrix():
    try:
        minx = request.args.get('minx')
        miny = request.args.get('miny')
        maxx = request.args.get('maxx')
        maxy = request.args.get('maxy')
        date1 = request.args.get('date1')
        date2 = request.args.get('date2')
        bounds = [minx, miny, maxx, maxy] if all([minx, miny, maxx, maxy]) else None
        # Convert dates to full year ranges
        year1 = date1.split('-')[0] if date1 else '2020'
        year2 = date2.split('-')[0] if date2 else '2024'
        date1_start = f"{year1}-01-01"
        date1_end = f"{year1}-12-31"
        date2_start = f"{year2}-01-01"
        date2_end = f"{year2}-12-31"
        data = get_transition_matrix_data(date1_start, date1_end, date2_start, date2_end, bounds=bounds)
        return jsonify(data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/area-summary')
def area_summary():
    try:
        minx = request.args.get('minx')
        miny = request.args.get('miny')
        maxx = request.args.get('maxx')
        maxy = request.args.get('maxy')
        date1 = request.args.get('date1')
        date2 = request.args.get('date2')
        bounds = [minx, miny, maxx, maxy] if all([minx, miny, maxx, maxy]) else None
        # Convert dates to full year ranges
        year1 = date1.split('-')[0] if date1 else '2020'
        year2 = date2.split('-')[0] if date2 else '2024'
        date1_start = f"{year1}-01-01"
        date1_end = f"{year1}-12-31"
        date2_start = f"{year2}-01-01"
        date2_end = f"{year2}-12-31"
        data = get_area_summary(date1_start, date1_end, date2_start, date2_end, bounds=bounds)
        return jsonify(data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500



@app.route('/api/pixel-history')
def pixel_history():
    try:
        lat = float(request.args.get('lat'))
        lng = float(request.args.get('lng'))
        date1 = request.args.get('date1')
        date2 = request.args.get('date2')
        # Assume date1 and date2 are years, create full year ranges
        year1 = date1.split('-')[0] if date1 else '2020'
        year2 = date2.split('-')[0] if date2 else '2024'
        date1_start = f"{year1}-01-01"
        date1_end = f"{year1}-12-31"
        date2_start = f"{year2}-01-01"
        date2_end = f"{year2}-12-31"
        data = get_pixel_history(lat, lng, date1_start, date1_end, date2_start, date2_end)
        return jsonify(data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/download/csv')
def download_csv():
    date1 = request.args.get('date1', '2020-01-01')
    date2 = request.args.get('date2', '2024-01-01')
    # Convert to full year ranges
    year1 = date1.split('-')[0]
    year2 = date2.split('-')[0]
    date1_start = f"{year1}-01-01"
    date1_end = f"{year1}-12-31"
    date2_start = f"{year2}-01-01"
    date2_end = f"{year2}-12-31"

    minx = request.args.get('minx')
    miny = request.args.get('miny')
    maxx = request.args.get('maxx')
    maxy = request.args.get('maxy')
    bounds = [minx, miny, maxx, maxy] if all([minx, miny, maxx, maxy]) else None

    transition_data = get_transition_matrix_data(date1_start, date1_end, date2_start, date2_end, bounds=bounds)
    file_path = generate_csv(transition_data)
    return send_file(file_path, as_attachment=True, download_name='transition_matrix.csv')

@app.route('/api/download/geotiff')
def download_geotiff():
    file_path = generate_mock_geotiff()
    return send_file(file_path, as_attachment=True, download_name='lulc_change.tif')

@app.route('/api/model-predictions', methods=['POST'])
def model_predictions():
    # Expect image data in request
    image_data = request.json.get('image_data')  # Assume base64 or numpy array
    date1 = request.json.get('date1', '2020-01-01')
    date2 = request.json.get('date2', '2024-01-01')
    if not image_data:
        return jsonify({'error': 'No image data provided'}), 400
    # Convert to numpy array (mock)
    image_array = np.random.rand(256, 256, 3)  # Mock image
    tensor = prepare_model_input(image_array)
    # Convert dates to full ranges
    year1 = date1.split('-')[0]
    year2 = date2.split('-')[0]
    date1_start = f"{year1}-01-01"
    date1_end = f"{year1}-12-31"
    date2_start = f"{year2}-01-01"
    date2_end = f"{year2}-12-31"
    predictions = get_model_predictions(tensor, date1_start, date1_end, date2_start, date2_end)

    # Update the transition matrix CSV with the new data
    update_transition_matrix_csv(predictions['transition_matrix'])

    return jsonify(predictions)

@app.route('/api/area-calculations', methods=['POST'])
def area_calculations():
    # Mock area maps
    area_map_2020 = np.random.randint(0, 5, (256, 256))
    area_map_2024 = np.random.randint(0, 5, (256, 256))
    areas_2020, areas_2024 = calculate_areas_for_timelines(area_map_2020, area_map_2024)
    return jsonify({
        'areas_2020': areas_2020,
        'areas_2024': areas_2024
    })

@app.route('/api/lat-long', methods=['POST'])
def lat_long():
    zip_path = request.json.get('zip_path')
    if not zip_path:
        return jsonify({'error': 'No zip path provided'}), 400
    bounds = get_lat_long_from_selected_area(zip_path)
    if bounds:
        return jsonify({
            'minx': bounds[0],
            'miny': bounds[1],
            'maxx': bounds[2],
            'maxy': bounds[3]
        })
    return jsonify({'error': 'Could not extract bounds'}), 400

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
