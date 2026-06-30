import { useState } from 'react';
import { useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import { Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material';
import { formatDistance, formatNumericHours } from '../common/util/formatter';
import ReportFilter from './components/ReportFilter';
import { useAttributePreference } from '../common/util/preferences';
import usePositionAttributes from '../common/attributes/usePositionAttributes';
import { useTranslation } from '../common/components/LocalizationProvider';
import PageLayout from '../common/components/PageLayout';
import ReportsMenu from './components/ReportsMenu';
import ColumnSelect from './components/ColumnSelect';
import usePersistedState from '../common/util/usePersistedState';
import { useCatch, useCatchCallback } from '../reactHelper';
import useReportStyles from './common/useReportStyles';
import TableShimmer from '../common/components/TableShimmer';
import fetchOrThrow from '../common/util/fetchOrThrow';
import exportExcel from '../common/util/exportExcel';
import { deviceEquality } from '../common/util/deviceEquality';

const columnsArray = [
  ['maintenanceName', 'sharedName'],
  ['type', 'sharedType'],
  ['current', 'reportMaintenanceCurrent'],
  ['nextDue', 'reportMaintenanceNextDue'],
  ['remaining', 'reportMaintenanceRemaining'],
  ['status', 'reportMaintenanceStatus'],
];
const columnsMap = new Map(columnsArray);

const MaintenanceReportPage = () => {
  const { classes } = useReportStyles();
  const t = useTranslation();
  const theme = useTheme();

  const positionAttributes = usePositionAttributes(t);

  const devices = useSelector((state) => state.devices.items, deviceEquality(['id', 'name']));
  const positions = useSelector((state) => state.session.positions);

  const distanceUnit = useAttributePreference('distanceUnit');

  const [columns, setColumns] = usePersistedState('maintenanceColumns', [
    'maintenanceName',
    'current',
    'nextDue',
    'status',
  ]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const onShow = useCatchCallback(
    async ({ deviceIds }) => {
      setLoading(true);
      try {
        const response = await fetchOrThrow('/api/maintenance', {
          headers: { Accept: 'application/json' },
        });
        const maintenances = await response.json();
        const rows = [];
        deviceIds.forEach((deviceId) => {
          const device = devices[deviceId];
          if (!device) {
            return;
          }
          maintenances.forEach((maintenance) => {
            const current =
              positions[deviceId]?.attributes?.[maintenance.type] ??
              device.attributes?.[maintenance.type];
            if (current === undefined || current === null) {
              return;
            }
            const { start, period } = maintenance;
            let nextDue;
            if (current < start) {
              nextDue = start;
            } else if (period > 0) {
              nextDue = start + Math.ceil((current - start) / period) * period;
            } else {
              nextDue = start;
            }
            const remaining = nextDue - current;
            let status;
            if (remaining <= 0) {
              status = 'overdue';
            } else if (period > 0 && remaining <= period * 0.1) {
              status = 'dueSoon';
            } else {
              status = 'ok';
            }
            rows.push({
              deviceId,
              maintenanceId: maintenance.id,
              maintenanceName: maintenance.name,
              type: maintenance.type,
              current,
              nextDue,
              remaining,
              status,
            });
          });
        });
        setItems(rows);
      } finally {
        setLoading(false);
      }
    },
    [devices, positions],
  );

  const formatType = (type) => {
    const attribute = positionAttributes[type];
    if (attribute?.dataType === 'distance') {
      return t('sharedDistance');
    }
    if (attribute?.dataType === 'hours') {
      return t('positionHours');
    }
    return type;
  };

  const formatByType = (type, value) => {
    const attribute = positionAttributes[type];
    if (attribute?.dataType === 'distance') {
      return formatDistance(value, distanceUnit, t);
    }
    if (attribute?.dataType === 'hours') {
      return formatNumericHours(value, t);
    }
    return value;
  };

  const formatValue = (item, key) => {
    switch (key) {
      case 'type':
        return formatType(item.type);
      case 'current':
      case 'nextDue':
      case 'remaining':
        return formatByType(item.type, item[key]);
      case 'status':
        switch (item.status) {
          case 'overdue':
            return t('reportMaintenanceOverdue');
          case 'dueSoon':
            return t('reportMaintenanceDueSoon');
          default:
            return t('reportMaintenanceOk');
        }
      default:
        return item[key];
    }
  };

  const onExport = useCatch(async () => {
    const rows = [];
    const deviceHeader = t('sharedDevice');
    items.forEach((item) => {
      const row = { [deviceHeader]: devices[item.deviceId]?.name || item.deviceId };
      columns.forEach((key) => {
        const header = t(columnsMap.get(key));
        row[header] = formatValue(item, key);
      });
      rows.push(row);
    });
    if (rows.length === 0) {
      return;
    }
    const title = t('reportMaintenance');
    const sheets = new Map([[title, rows]]);
    await exportExcel(title, 'maintenance.xlsx', sheets, theme);
  });

  return (
    <PageLayout menu={<ReportsMenu />} breadcrumbs={['reportTitle', 'reportMaintenance']}>
      <div className={classes.header}>
        <ReportFilter
          onShow={onShow}
          onExport={onExport}
          deviceType="multiple"
          loading={loading}
          formats={['xlsx']}
        >
          <ColumnSelect columns={columns} setColumns={setColumns} columnsArray={columnsArray} />
        </ReportFilter>
      </div>
      <Table>
        <TableHead>
          <TableRow>
            <TableCell>{t('sharedDevice')}</TableCell>
            {columns.map((key) => (
              <TableCell key={key}>{t(columnsMap.get(key))}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {!loading ? (
            items.map((item) => (
              <TableRow key={`${item.deviceId}_${item.maintenanceId}`}>
                <TableCell>{devices[item.deviceId]?.name || item.deviceId}</TableCell>
                {columns.map((key) => (
                  <TableCell key={key}>{formatValue(item, key)}</TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableShimmer columns={columns.length + 1} />
          )}
        </TableBody>
      </Table>
    </PageLayout>
  );
};

export default MaintenanceReportPage;
