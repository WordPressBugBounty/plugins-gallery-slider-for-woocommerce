import { useCallback, useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import {
	SWATCHES_SLUG,
	fetchPluginStatuses,
	installPlugin,
} from '../wizard/addons';

/**
 * State of the Smart Swatches plugin on this site, and the action that
 * installs or activates it.
 *
 * `status` is 'loading', 'unknown', 'missing' (not installed), 'inactive',
 * 'active' or 'busy' (installing or activating); `error` holds the last failure.
 *
 * @since 4.0.0
 * @param {boolean} canInstall Whether the user may install and activate plugins.
 * @return {Object} `{ status, isActivating, error, install, refresh }`.
 */
const useSwatchesPlugin = ( canInstall ) => {
	const [ current, setCurrent ] = useState( null );
	const [ status, setStatus ] = useState( 'loading' );
	const [ error, setError ] = useState( '' );

	const refresh = useCallback(
		async ( isCurrent = () => true ) => {
			if ( ! canInstall ) {
				return;
			}
			setStatus( 'loading' );
			setError( '' );
			try {
				const statuses = await fetchPluginStatuses();
				if ( ! isCurrent() ) {
					return;
				}
				const plugin = statuses[ SWATCHES_SLUG ] || null;
				setCurrent( plugin );
				setStatus( plugin ? plugin.status : 'missing' );
			} catch ( failure ) {
				if ( isCurrent() ) {
					setCurrent( null );
					setStatus( 'unknown' );
					setError(
						failure?.message ||
							__(
								'Could not load plugin statuses.',
								'gallery-slider-for-woocommerce'
							)
					);
				}
			}
		},
		[ canInstall ]
	);

	useEffect( () => {
		let isCurrent = true;
		refresh( () => isCurrent );
		return () => {
			isCurrent = false;
		};
	}, [ refresh ] );

	const install = useCallback( async () => {
		if ( 'missing' !== status && 'inactive' !== status ) {
			return;
		}
		setStatus( 'busy' );
		setError( '' );
		try {
			const plugin = await installPlugin( SWATCHES_SLUG, current );
			setCurrent( plugin );
			setStatus( 'active' );
		} catch ( failure ) {
			try {
				const statuses = await fetchPluginStatuses();
				const plugin = statuses[ SWATCHES_SLUG ] || null;
				setCurrent( plugin );
				setStatus( plugin ? plugin.status : 'missing' );
			} catch {
				setCurrent( null );
				setStatus( 'unknown' );
			}
			setError( failure.message );
		}
	}, [ status, current ] );

	return {
		status: canInstall ? status : 'missing',
		// Installed before (only activating): the busy label says so.
		isActivating: !! current && 'active' !== current.status,
		error,
		install,
		refresh,
	};
};

export default useSwatchesPlugin;
