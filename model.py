import torch
import segmentation_models_pytorch as smp
import numpy as np
from sklearn.metrics import confusion_matrix

# Define the classes
CLASSES = ['Forest', 'Water', 'Built-up', 'Agriculture', 'Barren']
NUM_CLASSES = len(CLASSES)

def load_pretrained_model():
    """
    Load the pretrained U-Net model with ResNet34 backbone.
    """
    model = smp.Unet(
        encoder_name="resnet34",        # The backbone
        encoder_weights="imagenet",     # Pretrained weights
        in_channels=3,                  # RGB channels (use 4 if including NIR)
        classes=NUM_CLASSES,            # Our 5 classes
        activation='softmax'            # Important for "Confidence Measures"
    )
    model.eval()  # Set to evaluation mode
    return model

def get_confidence(model, image_tensor):
    """
    Get confidence measures from the model predictions.
    """
    model.eval()
    with torch.no_grad():
        output = model(image_tensor)
        # Softmax gives a probability for each class per pixel
        probabilities = torch.softmax(output, dim=1)
        # The maximum value in the class dimension is our confidence score
        confidence_scores, predicted_classes = torch.max(probabilities, dim=1)
    return predicted_classes, confidence_scores

def generate_transition_matrix(map_2020, map_2024):
    """
    Generate the transition matrix from two classified maps.
    """
    # Flatten both maps into a 1D list of pixels
    y_true = map_2020.flatten()
    y_pred = map_2024.flatten()

    # This matrix shows how many pixels moved from Class X to Class Y
    matrix = confusion_matrix(y_true, y_pred, labels=list(range(NUM_CLASSES)))
    return matrix

def predict_hotspots(change_matrix, threshold=0.1):
    """
    Predict hotspots based on transition matrix (areas with high change).
    """
    # Simple heuristic: areas where change > threshold
    hotspots = np.where(change_matrix > threshold, 1, 0)
    return hotspots

def predict_area_change(areas_t1, areas_t2):
    """
    Predict change in area for each class.
    """
    changes = {cls: areas_t2[i] - areas_t1[i] for i, cls in enumerate(CLASSES)}
    return changes

def predict_class_change_likelihood(model, image_tensor):
    """
    Predict likelihood of class change for each class based on model confidence.
    """
    _, confidence_scores = get_confidence(model, image_tensor)
    # Likelihood could be based on low confidence areas (uncertainty)
    likelihood = 1 - confidence_scores.mean(dim=(1,2))  # Average confidence per class
    return {cls: likelihood[i].item() for i, cls in enumerate(CLASSES)}
