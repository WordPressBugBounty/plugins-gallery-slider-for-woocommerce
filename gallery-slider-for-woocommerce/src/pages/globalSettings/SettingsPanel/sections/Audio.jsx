import { __ } from '@wordpress/i18n';
import {
	CardSelect,
	IconPicker,
	SelectControl,
	Subheading,
	ToggleControl,
} from '../../../../components';
import { MoreInPro } from '../../../../components/Pro';
import { Field, Fields, GroupColors } from './Field';
import { AUDIO_ICONS, AUDIO_PLACEMENTS, AUDIO_STYLES } from './options';
import useGlobalSettings from './useGlobalSettings';

// "More Audio Options in Pro".
const MORE_ITEMS = [
	__( 'Multiple clips', 'gallery-slider-for-woocommerce' ),
	__( 'Custom or no cover', 'gallery-slider-for-woocommerce' ),
	__( 'Player width', 'gallery-slider-for-woocommerce' ),
	__( 'Active clip color', 'gallery-slider-for-woocommerce' ),
	__( 'Autoplay & loop', 'gallery-slider-for-woocommerce' ),
	__( 'Caption & clip count', 'gallery-slider-for-woocommerce' ),
	__( 'Show on mobile', 'gallery-slider-for-woocommerce' ),
].map( ( label ) => ( { label } ) );

/**
 * Product Gallery › Product Audio: the free part of the design's `audio`
 * section. The Card player below the gallery or in the product summary,
 * its play button and progress colors, and the time; the overlay and title
 * placements, the Pill and Mini players and the other options are Pro.
 * The clip is added per product in the Product Audio box of the product
 * editor.
 */
const Audio = () => {
	const { v, pluginUrl, bind } = useGlobalSettings();
	const isOn = !! v.product_audio;

	return (
		<Fields>
			<Field>
				<ToggleControl
					label={ __(
						'Product Audio',
						'gallery-slider-for-woocommerce'
					) }
					{ ...bind( 'product_audio' ) }
				/>
			</Field>

			<Field show={ isOn }>
				<Subheading
					label={ __( 'Layout', 'gallery-slider-for-woocommerce' ) }
				/>
			</Field>
			<Field show={ isOn }>
				<SelectControl
					label={ __(
						'Placement',
						'gallery-slider-for-woocommerce'
					) }
					{ ...bind( 'audio_placement' ) }
					options={ AUDIO_PLACEMENTS }
				/>
			</Field>
			<Field show={ isOn }>
				<CardSelect
					label={ __(
						'Player Style',
						'gallery-slider-for-woocommerce'
					) }
					{ ...bind( 'audio_style' ) }
					columns={ 3 }
					previewHeight={ 64 }
					imageSize={ [ 104, 64 ] }
					collapseLocked={ false }
					lockedAction="pricing"
					options={ AUDIO_STYLES.map(
						( [ value, label, locked ] ) => ( {
							value,
							label,
							image: pluginUrl
								? `${ pluginUrl }admin/img/audio/player-${ value }.svg`
								: '',
							locked,
						} )
					) }
				/>
			</Field>

			<Field show={ isOn }>
				<Subheading
					label={ __(
						'Play Button',
						'gallery-slider-for-woocommerce'
					) }
				/>
			</Field>
			<Field show={ isOn }>
				<IconPicker
					label={ __(
						'Audio Icon',
						'gallery-slider-for-woocommerce'
					) }
					{ ...bind( 'audio_icon' ) }
					options={ AUDIO_ICONS }
					columns={ 6 }
				/>
			</Field>
			<Field show={ isOn }>
				<GroupColors
					groupKey="audio_button_color"
					items={ [
						[
							'icon',
							__( 'Icon', 'gallery-slider-for-woocommerce' ),
						],
						[
							'bg',
							__(
								'Background',
								'gallery-slider-for-woocommerce'
							),
						],
					] }
				/>
			</Field>

			<Field show={ isOn }>
				<Subheading
					label={ __( 'Progress', 'gallery-slider-for-woocommerce' ) }
				/>
			</Field>
			<Field show={ isOn }>
				<GroupColors
					groupKey="audio_progress_color"
					items={ [
						[
							'progress',
							__(
								'Progress Color',
								'gallery-slider-for-woocommerce'
							),
						],
						[
							'track',
							__(
								'Track Color',
								'gallery-slider-for-woocommerce'
							),
						],
					] }
				/>
			</Field>

			<Field show={ isOn }>
				<Subheading
					label={ __( 'Behavior', 'gallery-slider-for-woocommerce' ) }
				/>
			</Field>
			<Field show={ isOn }>
				<ToggleControl
					label={ __(
						'Show Time',
						'gallery-slider-for-woocommerce'
					) }
					{ ...bind( 'audio_show_time' ) }
				/>
			</Field>
			<Field show={ isOn }>
				<MoreInPro
					title={ __(
						'More Audio Options in Pro',
						'gallery-slider-for-woocommerce'
					) }
					description={ __(
						'More playback and display control for product audio.',
						'gallery-slider-for-woocommerce'
					) }
					items={ MORE_ITEMS }
				/>
			</Field>
		</Fields>
	);
};

export default Audio;
