import { OilTempThermometerSvg } from './OilTempThermometerSvg';
import { KnifeCutVisualizerSvg } from './KnifeCutVisualizerSvg';
import { HeatControlWokSvg } from './HeatControlWokSvg';
import { CookwareRadarSvg } from './CookwareRadarSvg';
import { FlavorMatrixChartSvg } from './FlavorMatrixChartSvg';

export interface ConceptVisualDiagramProps {
  diagramId: string | null;
  className?: string;
}

export function ConceptVisualDiagram({
  diagramId,
  className,
}: ConceptVisualDiagramProps) {
  if (!diagramId) return null;

  const normalized = diagramId.trim().toLowerCase().replace(/_/g, '-');

  switch (normalized) {
    case 'oil-temp':
    case 'oil-temp-thermometer':
      return <OilTempThermometerSvg className={className} />;
    case 'knife-cut':
    case 'knife-cut-visualizer':
      return <KnifeCutVisualizerSvg className={className} />;
    case 'heat-wok':
    case 'heat-control-wok':
      return <HeatControlWokSvg className={className} />;
    case 'cookware-radar':
      return <CookwareRadarSvg className={className} />;
    case 'flavor-matrix':
    case 'flavor-matrix-chart':
      return <FlavorMatrixChartSvg className={className} />;
    default:
      return null;
  }
}
