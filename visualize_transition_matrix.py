import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns
import networkx as nx

# Load the transition matrix from CSV
df = pd.read_csv('transition_matrix.csv', index_col=0)

# Convert to numpy array and normalize to probabilities
matrix = df.values.astype(float)
row_sums = matrix.sum(axis=1, keepdims=True)
# Avoid division by zero
row_sums[row_sums == 0] = 1
transition_matrix = matrix / row_sums

print("Transition Matrix (Probabilities):")
print(transition_matrix)
print("\nClasses:", df.index.tolist())

# 1. Heatmap Visualization using Seaborn
def plot_heatmap():
    plt.figure(figsize=(10, 8))
    sns.heatmap(transition_matrix,
                annot=True,
                fmt='.3f',
                cmap='Blues',
                xticklabels=df.columns,
                yticklabels=df.index,
                cbar_kws={'label': 'Transition Probability'})
    plt.title('Land Cover Transition Matrix Heatmap')
    plt.xlabel('To Class')
    plt.ylabel('From Class')
    plt.tight_layout()
    plt.savefig('transition_matrix_heatmap.png', dpi=300, bbox_inches='tight')
    plt.show()

# 2. Directed Graph Visualization using NetworkX
def plot_directed_graph():
    # Create directed graph
    G = nx.DiGraph()

    # Add nodes
    classes = df.index.tolist()
    for cls in classes:
        G.add_node(cls)

    # Add edges with weights
    for i, from_class in enumerate(classes):
        for j, to_class in enumerate(classes):
            weight = transition_matrix[i, j]
            if weight > 0.01:  # Only show significant transitions
                G.add_edge(from_class, to_class, weight=weight)

    # Draw the graph
    plt.figure(figsize=(12, 10))

    # Node positions
    pos = nx.spring_layout(G, seed=42, k=2)

    # Draw nodes
    nx.draw_networkx_nodes(G, pos, node_size=2000, node_color='lightblue', alpha=0.7)

    # Draw edges with varying thickness
    edges = G.edges()
    weights = [G[u][v]['weight'] * 10 for u, v in edges]  # Scale for visibility

    nx.draw_networkx_edges(G, pos, width=weights, edge_color='gray',
                          arrows=True, arrowsize=20, alpha=0.6)

    # Draw labels
    nx.draw_networkx_labels(G, pos, font_size=10, font_weight='bold')

    # Draw edge labels (probabilities)
    edge_labels = {(u, v): f'{G[u][v]["weight"]:.3f}' for u, v in edges}
    nx.draw_networkx_edge_labels(G, pos, edge_labels, font_size=8)

    plt.title('Land Cover Transition Matrix - Directed Graph\n(Only showing transitions > 1%)')
    plt.axis('off')
    plt.tight_layout()
    plt.savefig('transition_matrix_graph.png', dpi=300, bbox_inches='tight')
    plt.show()

# 3. Sankey Diagram (simplified version using matplotlib)
def plot_sankey():
    classes = df.index.tolist()
    n_classes = len(classes)

    # For demonstration, we'll show the initial distribution and one step transition
    # Assuming equal initial distribution for simplicity
    initial_dist = np.ones(n_classes) / n_classes

    # Apply one transition
    final_dist = np.dot(initial_dist, transition_matrix)

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(15, 8))

    # Initial distribution
    ax1.barh(classes, initial_dist, color='lightcoral', alpha=0.7)
    ax1.set_title('Initial Distribution (t)')
    ax1.set_xlabel('Proportion')

    # Final distribution
    ax2.barh(classes, final_dist, color='lightgreen', alpha=0.7)
    ax2.set_title('After One Transition (t+1)')
    ax2.set_xlabel('Proportion')

    plt.tight_layout()
    plt.savefig('transition_matrix_sankey.png', dpi=300, bbox_inches='tight')
    plt.show()

if __name__ == "__main__":
    print("Generating visualizations...")

    try:
        plot_heatmap()
        print("Heatmap saved as 'transition_matrix_heatmap.png'")
    except Exception as e:
        print(f"Error creating heatmap: {e}")

    try:
        plot_directed_graph()
        print("Directed graph saved as 'transition_matrix_graph.png'")
    except Exception as e:
        print(f"Error creating directed graph: {e}")

    try:
        plot_sankey()
        print("Sankey diagram saved as 'transition_matrix_sankey.png'")
    except Exception as e:
        print(f"Error creating Sankey diagram: {e}")

    print("Visualization complete!")
