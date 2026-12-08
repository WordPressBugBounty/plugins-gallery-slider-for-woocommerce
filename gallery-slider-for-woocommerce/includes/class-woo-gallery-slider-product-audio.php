<?php
/**
 * Product Audio: the audio clip of a product (`wcgs_product_audio` meta)
 * and its Product Audio box on the product edit screen.
 *
 * @link       https://shapedplugin.com/
 * @since      4.1.0
 *
 * @package    Woo_Gallery_Slider
 * @subpackage Woo_Gallery_Slider/includes
 * @author     ShapedPlugin <support@shapedplugin.com>
 */

// don't call the file directly.
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Stores, sanitizes and resolves a product's audio clip.
 *
 * A clip is `{ title, caption, source, attachment_id, url, cover_id }`:
 * `source` is `upload` (an audio attachment of the Media Library) or `url`
 * (an http(s) audio URL, or a streaming link). The meta is shared with Reno
 * Product Gallery Pro, which stores a list of clips: the free plugin plays
 * and edits the first one, and keeps the others (and the caption and cover
 * fields it doesn't edit) as they are, so they are still there after an
 * upgrade to Pro. A clip from a URL is a Pro feature: the free plugin plays
 * a clip's uploaded file only, and keeps its URL for Pro.
 */
class Woo_Gallery_Slider_Product_Audio {

	/**
	 * Product meta holding the clips.
	 *
	 * @since 4.1.0
	 * @var string
	 */
	const META_KEY = 'wcgs_product_audio';

	/**
	 * Most clips kept in the meta (Pro's limit; the free box edits the first).
	 *
	 * @since 4.1.0
	 * @var int
	 */
	const MAX_CLIPS = 20;

	/**
	 * Nonce action and field of the Product Audio box.
	 *
	 * @since 4.1.0
	 * @var string
	 */
	const NONCE = 'wcgs_product_audio_nonce';

	/**
	 * ID of the Product Audio box.
	 *
	 * @since 4.1.0
	 * @var string
	 */
	const BOX_ID = 'wcgs_product_audio_box';

	/**
	 * Placements in the product summary, and the WooCommerce hook (classic
	 * templates) that prints each one's slot. The Add to Cart hooks fire in
	 * block themes too (the Add to Cart Form block prints the template); the
	 * short description placement uses the blocks there. Below Gallery needs
	 * no slot: the player goes inside the gallery.
	 *
	 * @since 4.1.0
	 * @var array
	 */
	const SLOTS = array(
		'below_excerpt' => array( 'woocommerce_single_product_summary', 21 ),
		'above_cart'    => array( 'woocommerce_before_add_to_cart_form', 10 ),
		'below_cart'    => array( 'woocommerce_after_add_to_cart_form', 10 ),
	);

	/**
	 * Slots to print on this request.
	 *
	 * @since 4.1.0
	 * @var string[]
	 */
	private static $slots = array();

	/**
	 * Slots already printed (each prints once).
	 *
	 * @since 4.1.0
	 * @var bool[]
	 */
	private static $printed = array();

	/**
	 * Register the hooks.
	 *
	 * @since 4.1.0
	 * @return void
	 */
	public static function init() {
		add_action( 'init', array( __CLASS__, 'register_meta' ) );
		add_filter( 'rest_prepare_product', array( __CLASS__, 'rest_prepare_product' ), 10, 2 );
		if ( is_admin() ) {
			add_action( 'add_meta_boxes_product', array( __CLASS__, 'add_meta_box' ) );
			add_filter( 'get_user_option_meta-box-order_product', array( __CLASS__, 'meta_box_order' ) );
			add_action( 'woocommerce_process_product_meta', array( __CLASS__, 'save_meta_box' ) );
			add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue_assets' ) );
		}
	}

	/**
	 * Register the product meta, with its sanitizing and REST access.
	 *
	 * @since 4.1.0
	 * @return void
	 */
	public static function register_meta() {
		register_post_meta(
			'product',
			self::META_KEY,
			array(
				'type'              => 'array',
				'description'       => __( 'Audio clips Reno Product Gallery plays for this product.', 'gallery-slider-for-woocommerce' ),
				'single'            => true,
				'default'           => array(),
				'show_in_rest'      => array(
					'schema' => array(
						'type'  => 'array',
						'items' => array(
							'type'                 => 'object',
							'additionalProperties' => false,
							'properties'           => array(
								'title'         => array( 'type' => 'string' ),
								'caption'       => array( 'type' => 'string' ),
								'source'        => array(
									'type' => 'string',
									'enum' => array( 'upload', 'url' ),
								),
								'attachment_id' => array( 'type' => 'integer' ),
								'url'           => array( 'type' => 'string' ),
								'cover_id'      => array( 'type' => 'integer' ),
							),
						),
					),
				),
				'sanitize_callback' => array( __CLASS__, 'sanitize_clips' ),
				'auth_callback'     => array( __CLASS__, 'can_edit' ),
			)
		);
	}

	/**
	 * Only users who can edit the product may change its clips.
	 *
	 * @since 4.1.0
	 * @param bool   $allowed  Whether the user can edit the meta.
	 * @param string $meta_key Meta key.
	 * @param int    $post_id  Product ID.
	 * @return bool
	 */
	public static function can_edit( $allowed, $meta_key, $post_id ) {
		return current_user_can( 'edit_post', $post_id );
	}

	/**
	 * Only users who can edit the product read its clips through the REST
	 * API (`wp/v2/product`): for anyone else WordPress would list them in the
	 * product's `meta`, even when the product is password protected.
	 *
	 * @since 4.1.0
	 * @param WP_REST_Response $response Product response.
	 * @param WP_Post          $post     Product.
	 * @return WP_REST_Response
	 */
	public static function rest_prepare_product( $response, $post ) {
		$data = $response instanceof WP_REST_Response ? $response->get_data() : null;
		if ( ! isset( $data['meta'] ) || ! is_array( $data['meta'] ) || ! array_key_exists( self::META_KEY, $data['meta'] ) || current_user_can( 'edit_post', $post->ID ) ) {
			return $response;
		}
		unset( $data['meta'][ self::META_KEY ] );
		$response->set_data( $data );
		return $response;
	}

	/**
	 * Clips to store: each field sanitized, clips with neither a file nor a
	 * URL dropped, at most MAX_CLIPS. Every field is kept (the caption and
	 * cover are Pro's, edited there, and so is a clip's URL), so saving here
	 * loses nothing.
	 *
	 * @since 4.1.0
	 * @param mixed $value Clips (array, or its JSON).
	 * @return array
	 */
	public static function sanitize_clips( $value ) {
		return self::clean_clips( $value, false );
	}

	/**
	 * Clips sanitized as sanitize_clips() does. On read, a clip whose audio
	 * file was deleted from the Media Library is kept even with no URL, with
	 * `file_deleted`: the box shows it rather than lose it unseen (the next
	 * save drops it, as the box warns).
	 *
	 * @since 4.1.0
	 * @param mixed $value   Clips (array, or its JSON).
	 * @param bool  $on_read Whether the clips are read, not stored.
	 * @return array
	 */
	private static function clean_clips( $value, $on_read ) {
		if ( is_string( $value ) ) {
			$value = json_decode( $value, true );
		}
		if ( ! is_array( $value ) ) {
			return array();
		}

		$clips = array();
		foreach ( $value as $clip ) {
			if ( ! is_array( $clip ) ) {
				continue;
			}
			$source        = isset( $clip['source'] ) && 'url' === $clip['source'] ? 'url' : 'upload';
			$attachment_id = isset( $clip['attachment_id'] ) ? absint( $clip['attachment_id'] ) : 0;
			$url           = isset( $clip['url'] ) && is_string( $clip['url'] ) ? self::sanitize_url( $clip['url'] ) : '';
			$cover_id      = isset( $clip['cover_id'] ) ? absint( $clip['cover_id'] ) : 0;
			$file_deleted  = false;

			if ( $attachment_id && ! wp_attachment_is( 'audio', $attachment_id ) ) {
				$attachment_id = 0;
				$file_deleted  = $on_read;
			}
			if ( $cover_id && ! wp_attachment_is_image( $cover_id ) ) {
				$cover_id = 0;
			}
			// Both sources are kept, as Pro keeps them (its box switches
			// between Upload and URL); a clip with neither is dropped.
			if ( ! $attachment_id && '' === $url && ! $file_deleted ) {
				continue;
			}

			$item = array(
				'title'         => isset( $clip['title'] ) && is_scalar( $clip['title'] ) ? sanitize_text_field( (string) $clip['title'] ) : '',
				'caption'       => isset( $clip['caption'] ) && is_scalar( $clip['caption'] ) ? sanitize_text_field( (string) $clip['caption'] ) : '',
				'source'        => $source,
				'attachment_id' => $attachment_id,
				'url'           => $url,
				'cover_id'      => $cover_id,
			);
			if ( $file_deleted ) {
				$item['file_deleted'] = true;
			}
			$clips[] = $item;
			if ( count( $clips ) >= self::MAX_CLIPS ) {
				break;
			}
		}
		return $clips;
	}

	/**
	 * An audio URL to store: an http(s) URL, else ''.
	 *
	 * The extension is not checked: podcast hosts and CDNs often serve audio
	 * from URLs without one. The free plugin only keeps the URL for Pro,
	 * which plays it (as an `<audio>` source, or a streaming link's embed).
	 *
	 * @since 4.1.0
	 * @param string $url URL.
	 * @return string
	 */
	public static function sanitize_url( $url ) {
		// esc_url_raw() returns '' for any other protocol (javascript:, data:…).
		return esc_url_raw( trim( $url ), array( 'http', 'https' ) );
	}

	/**
	 * The stored clips of a product, sanitized again on read (attachments may
	 * have been deleted since: such a clip keeps its place, with
	 * `file_deleted`, see clean_clips()).
	 *
	 * @since 4.1.0
	 * @param int $product_id Product ID.
	 * @return array
	 */
	public static function get_stored_clips( $product_id ) {
		$clips = get_post_meta( $product_id, self::META_KEY, true );
		if ( ! is_array( $clips ) || ! $clips ) {
			return array();
		}
		// The clips' files and covers in one query (each is checked, then read, one by one).
		$ids = array();
		foreach ( $clips as $clip ) {
			if ( is_array( $clip ) ) {
				$ids[] = isset( $clip['attachment_id'] ) ? absint( $clip['attachment_id'] ) : 0;
				$ids[] = isset( $clip['cover_id'] ) ? absint( $clip['cover_id'] ) : 0;
			}
		}
		$ids = array_values( array_unique( array_filter( $ids ) ) );
		if ( count( $ids ) > 1 ) {
			_prime_post_caches( $ids, false, true );
		}
		return self::clean_clips( $clips, true );
	}

	/**
	 * The clip the player plays, as it reads it: the product's first clip
	 * with an uploaded file, `{ title, src, duration }`, in a list (empty
	 * when there is none).
	 *
	 * A clip's URL doesn't play here: clips from a URL (an audio file's, or
	 * a streaming link) are a Pro feature. The box shows a clip's file
	 * whatever its source (a clip set to its URL in Pro may keep one), and
	 * that file plays.
	 *
	 * @since 4.1.0
	 * @param int $product_id Product ID.
	 * @return array
	 */
	public static function get_clips( $product_id ) {
		$clips = array();
		foreach ( self::get_stored_clips( $product_id ) as $clip ) {
			if ( ! $clip['attachment_id'] ) {
				continue;
			}
			$src = (string) wp_get_attachment_url( $clip['attachment_id'] );
			if ( '' === $src ) {
				continue;
			}
			$title    = $clip['title'];
			$duration = 0;
			$meta     = wp_get_attachment_metadata( $clip['attachment_id'] );
			if ( is_array( $meta ) && ! empty( $meta['length'] ) ) {
				$duration = (int) $meta['length'];
			}
			if ( '' === $title ) {
				// The raw title: get_the_title() adds entities (&#8217;). Its own (&amp;) are decoded below.
				$title = (string) get_post_field( 'post_title', $clip['attachment_id'], 'raw' );
			}
			if ( '' === $title ) {
				$path  = wp_parse_url( $src, PHP_URL_PATH );
				$title = $path ? rawurldecode( wp_basename( $path ) ) : '';
			}
			if ( '' === $title ) {
				$title = __( 'Audio clip', 'gallery-slider-for-woocommerce' );
			}
			$clips[] = array(
				// Plain text, as the player sets it: WordPress stores an attachment's
				// title as HTML ("&" as "&amp;"), and a clip's title may have been filled from it.
				'title'    => html_entity_decode( wp_strip_all_tags( $title ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ),
				'src'      => esc_url_raw( $src ),
				'duration' => $duration,
			);
			// One clip: more clips per product are a Pro feature.
			break;
		}

		/**
		 * Filters the audio clip the player shows for a product.
		 *
		 * @since 4.1.0
		 * @param array $clips      `[ { title, src, duration } ]`.
		 * @param int   $product_id Product ID.
		 */
		return array_slice( (array) apply_filters( 'wcgs_product_audio_clips', $clips, $product_id ), 0, 1 );
	}

	/**
	 * The product image the player shows as its cover.
	 *
	 * @since 4.1.0
	 * @param int $product_id Product ID.
	 * @return string URL, or ''.
	 */
	public static function product_image( $product_id ) {
		$image_id = get_post_thumbnail_id( $product_id );
		return $image_id ? (string) wp_get_attachment_image_url( $image_id, 'woocommerce_gallery_thumbnail' ) : '';
	}

	/**
	 * Print the player's slot at these summary placements of the product
	 * page. Call it on `wp` or earlier: a block theme renders its template
	 * before `wp_enqueue_scripts`.
	 *
	 * @since 4.1.0
	 * @param string[] $slots Keys of SLOTS.
	 * @return void
	 */
	public static function add_slot_hooks( $slots ) {
		$slots = array_values( array_intersect( (array) $slots, array_keys( self::SLOTS ) ) );
		if ( ! $slots ) {
			return;
		}
		self::$slots = array_values( array_unique( array_merge( self::$slots, $slots ) ) );
		foreach ( $slots as $slot ) {
			list( $hook, $priority ) = self::SLOTS[ $slot ];
			add_action(
				$hook,
				function () use ( $slot ) {
					self::print_slot( $slot );
				},
				$priority
			);
		}
		add_filter( 'render_block_core/post-excerpt', array( __CLASS__, 'render_excerpt_block' ), 10, 3 );
		add_filter( 'render_block_woocommerce/product-summary', array( __CLASS__, 'render_excerpt_block' ), 10, 3 );
	}

	/**
	 * Print a slot once, for the product of the page only (not for another
	 * product's Add to Cart form on it).
	 *
	 * @since 4.1.0
	 * @param string $slot Slot.
	 * @return void
	 */
	public static function print_slot( $slot ) {
		global $product;
		if ( ! empty( self::$printed[ $slot ] ) ) {
			return;
		}
		// In a block theme WooCommerce runs woocommerce_single_product_summary
		// from a render_block filter, just before the short description block:
		// the slot below the short description comes from render_excerpt_block()
		// there instead, or it lands above the short description.
		if ( 'below_excerpt' === $slot && doing_filter( 'render_block' ) ) {
			return;
		}
		if ( is_a( $product, 'WC_Product' ) && $product->get_id() !== get_queried_object_id() ) {
			return;
		}
		echo self::slot_html( $slot ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped in slot_html().
	}

	/**
	 * The (empty) element the player mounts into.
	 *
	 * @since 4.1.0
	 * @param string $slot Slot.
	 * @return string
	 */
	public static function slot_html( $slot ) {
		self::$printed[ $slot ] = true;
		return '<div class="wcgs-audio-slot" data-slot="' . esc_attr( $slot ) . '"></div>';
	}

	/**
	 * Whether a rendered block is the page's own product, outside any query
	 * loop (related products, product collections).
	 *
	 * @since 4.1.0
	 * @param array    $block    Parsed block.
	 * @param WP_Block $instance Block instance.
	 * @return bool
	 */
	private static function is_main_product_block( $block, $instance ) {
		if ( ! is_singular( 'product' ) || ! $instance instanceof WP_Block ) {
			return false;
		}
		$context = $instance->context;
		if ( isset( $context['queryId'] ) || isset( $context['query'] ) ) {
			return false;
		}
		$namespace = isset( $block['attrs']['__woocommerceNamespace'] ) ? (string) $block['attrs']['__woocommerceNamespace'] : '';
		if ( false !== strpos( $namespace, 'product-collection' ) ) {
			return false;
		}
		$post_id = isset( $context['postId'] ) ? (int) $context['postId'] : get_the_ID();
		return get_queried_object_id() === $post_id;
	}

	/**
	 * Block themes: the slot below the short description.
	 *
	 * @since 4.1.0
	 * @param string   $content  Block output.
	 * @param array    $block    Parsed block.
	 * @param WP_Block $instance Block instance.
	 * @return string
	 */
	public static function render_excerpt_block( $content, $block, $instance = null ) {
		if ( in_array( 'below_excerpt', self::$slots, true ) && empty( self::$printed['below_excerpt'] ) && self::is_main_product_block( $block, $instance ) ) {
			$content .= self::slot_html( 'below_excerpt' );
		}
		return $content;
	}

	/**
	 * Selectors the player falls back to when no slot was printed (an
	 * out-of-stock product has no Add to Cart form, a theme may leave out a
	 * hook, a page may have no gallery): `{ placement: [ selector, 'before'|'after' ] }`.
	 * Below Gallery falls back to below the title.
	 *
	 * @since 4.1.0
	 * @return array
	 */
	public static function anchors() {
		$title   = '.product_title, .wp-block-post-title';
		$excerpt = '.woocommerce-product-details__short-description, .wp-block-post-excerpt, .wp-block-woocommerce-product-summary';
		$cart    = 'form.cart, .wp-block-add-to-cart-form, .wp-block-woocommerce-add-to-cart-with-options, .summary .stock, .wp-block-woocommerce-product-stock-indicator';

		/**
		 * Filters where the audio player goes when the page has no slot for its placement.
		 *
		 * @since 4.1.0
		 * @param array $anchors `{ placement: [ CSS selector, 'before'|'after' ] }`.
		 */
		return apply_filters(
			'wcgs_audio_anchors',
			array(
				'below_title'   => array( $title, 'after' ),
				'below_excerpt' => array( $excerpt, 'after' ),
				'above_cart'    => array( $cart, 'before' ),
				'below_cart'    => array( $cart, 'after' ),
			)
		);
	}

	/**
	 * Settings of the player: the free Product Audio settings of the
	 * effective settings (WCGS_Public_Helper::free_settings() applied).
	 *
	 * @since 4.1.0
	 * @param array $settings Effective settings (global settings with the product's layout).
	 * @return array
	 */
	public static function player_settings( $settings ) {
		$settings = (array) $settings;
		$result   = array_intersect_key( $settings, array_flip( array( 'product_audio', 'audio_placement', 'audio_style', 'audio_icon', 'audio_progress_color', 'audio_show_time' ) ) );
		// The button's colors; its hover colors are Pro's.
		if ( isset( $settings['audio_button_color'] ) && is_array( $settings['audio_button_color'] ) ) {
			$result['audio_button_color'] = array_intersect_key( $settings['audio_button_color'], array_flip( array( 'icon', 'bg' ) ) );
		}
		return $result;
	}

	/**
	 * Translated strings of the player.
	 *
	 * @since 4.1.0
	 * @return array
	 */
	public static function i18n() {
		return array(
			'player' => __( 'Audio player', 'gallery-slider-for-woocommerce' ),
			/* translators: %s: audio clip title. */
			'play'   => __( 'Play %s', 'gallery-slider-for-woocommerce' ),
			/* translators: %s: audio clip title. */
			'pause'  => __( 'Pause %s', 'gallery-slider-for-woocommerce' ),
			'seek'   => __( 'Seek', 'gallery-slider-for-woocommerce' ),
		);
	}

	/**
	 * Add the Product Audio box to the product edit screen.
	 *
	 * @since 4.1.0
	 * @return void
	 */
	public static function add_meta_box() {
		// Always shown, even while Product Audio is off in the settings: a clip can be added before turning it on.
		$title = esc_html__( 'Product Audio', 'gallery-slider-for-woocommerce' );
		// A WooCommerce help tip in the title, as WooCommerce's own boxes do (Product short description).
		if ( function_exists( 'wc_help_tip' ) ) {
			$title .= wc_help_tip(
				sprintf(
					/* translators: %s: name of the Product Audio settings section. */
					__( 'Add a clip like a designer note or care guide. Player style is set in %s.', 'gallery-slider-for-woocommerce' ),
					'<strong>' . __( 'Product Gallery › Product Audio', 'gallery-slider-for-woocommerce' ) . '</strong>'
				),
				true
			);
		}
		// Low, added after WooCommerce's boxes (add_meta_boxes_product runs after add_meta_boxes): below Product gallery.
		add_meta_box( self::BOX_ID, $title, array( __CLASS__, 'render_meta_box' ), 'product', 'side', 'low' );
	}

	/**
	 * Place the box below Product gallery. WooCommerce saves a default side
	 * order for each user (submitdiv, postimagediv, woocommerce-product-images,
	 * …), and boxes missing from it go last; so while the saved order doesn't
	 * mention this box, it is put after the gallery. Once the user moves it,
	 * their order is kept as saved.
	 *
	 * @since 4.1.0
	 * @param mixed $order Saved order `{ side, normal, advanced }`, or false.
	 * @return mixed
	 */
	public static function meta_box_order( $order ) {
		if ( ! is_array( $order ) || empty( $order['side'] ) || false !== strpos( implode( ',', $order ), self::BOX_ID ) ) {
			return $order;
		}
		$side  = explode( ',', $order['side'] );
		$index = array_search( 'woocommerce-product-images', $side, true );
		if ( false === $index ) {
			return $order;
		}
		array_splice( $side, $index + 1, 0, self::BOX_ID );
		$order['side'] = implode( ',', $side );
		return $order;
	}

	/**
	 * Print the Product Audio box. The clip card is drawn by
	 * `public/js/product-audio.js` from the JSON in the hidden field, which
	 * holds every stored clip: the box edits the first one and saves the
	 * others back unchanged.
	 *
	 * @since 4.1.0
	 * @param WP_Post $post Product.
	 * @return void
	 */
	public static function render_meta_box( $post ) {
		$clips = array();
		foreach ( self::get_stored_clips( $post->ID ) as $clip ) {
			$clips[] = self::admin_clip( $clip );
		}
		?>
		<div class="wcgs-audio-box">
			<?php wp_nonce_field( self::NONCE, self::NONCE ); ?>
			<input type="hidden" name="<?php echo esc_attr( self::META_KEY ); ?>" class="wcgs-audio-box__input" value="<?php echo esc_attr( wp_json_encode( $clips ) ); ?>">
			<div class="wcgs-audio-box__list"></div>
			<button type="button" class="wcgs-audio-box__add">
				<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 5v10M5 10h10"></path></svg>
				<?php esc_html_e( 'Add Audio Clip', 'gallery-slider-for-woocommerce' ); ?>
			</button>
		</div>
		<?php
	}

	/**
	 * A stored clip with what the box shows of its file (and its read-only
	 * `file_deleted`, which the box never saves).
	 *
	 * @since 4.1.0
	 * @param array $clip Stored clip.
	 * @return array
	 */
	private static function admin_clip( $clip ) {
		$file = '';
		$info = '';
		if ( $clip['attachment_id'] ) {
			$path = get_attached_file( $clip['attachment_id'] );
			$file = $path ? wp_basename( $path ) : (string) get_post_field( 'post_title', $clip['attachment_id'], 'raw' );
			$meta = wp_get_attachment_metadata( $clip['attachment_id'] );
			$bits = array();
			if ( is_array( $meta ) && ! empty( $meta['length_formatted'] ) ) {
				$bits[] = $meta['length_formatted'];
			}
			if ( is_array( $meta ) && ! empty( $meta['filesize'] ) ) {
				$bits[] = size_format( $meta['filesize'] );
			}
			$info = implode( ' · ', $bits );
		}
		return array_merge(
			$clip,
			array(
				'file' => $file,
				'info' => $info,
			)
		);
	}

	/**
	 * Save the Product Audio box.
	 *
	 * Runs on `woocommerce_process_product_meta`, after WooCommerce checked
	 * its own nonce and that the user can edit the product.
	 *
	 * @since 4.1.0
	 * @param int $post_id Product ID.
	 * @return void
	 */
	public static function save_meta_box( $post_id ) {
		if ( ! isset( $_POST[ self::NONCE ] ) || ! wp_verify_nonce( sanitize_key( wp_unslash( $_POST[ self::NONCE ] ) ), self::NONCE ) ) {
			return;
		}
		if ( ! current_user_can( 'edit_post', $post_id ) || ! isset( $_POST[ self::META_KEY ] ) ) {
			return;
		}
		// Sanitized field by field in sanitize_clips().
		$clips = self::sanitize_clips( wp_unslash( $_POST[ self::META_KEY ] ) ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
		if ( $clips ) {
			// update_post_meta() unslashes its value: slashed, a title keeps its backslashes.
			update_post_meta( $post_id, self::META_KEY, wp_slash( $clips ) );
		} else {
			delete_post_meta( $post_id, self::META_KEY );
		}
	}

	/**
	 * Load the box's script and styles on the product edit screen only.
	 *
	 * @since 4.1.0
	 * @param string $hook_suffix Admin page.
	 * @return void
	 */
	public static function enqueue_assets( $hook_suffix ) {
		$screen = get_current_screen();
		if ( ! in_array( $hook_suffix, array( 'post.php', 'post-new.php' ), true ) || ! $screen || 'product' !== $screen->post_type ) {
			return;
		}
		wp_enqueue_media();
		// One file for the player and this box (registered in register_all_scripts()).
		wp_enqueue_style( 'wcgs-product-audio' );
		wp_enqueue_script( 'wcgs-product-audio' );
		wp_localize_script(
			'wcgs-product-audio',
			'wcgsProductAudio',
			array(
				'i18n'   => array(
					'title'       => __( 'Clip title', 'gallery-slider-for-woocommerce' ),
					'upload'      => __( 'Upload', 'gallery-slider-for-woocommerce' ),
					'url'         => __( 'URL', 'gallery-slider-for-woocommerce' ),
					'chooseFile'  => __( 'Choose file', 'gallery-slider-for-woocommerce' ),
					'noFile'      => __( 'No file chosen', 'gallery-slider-for-woocommerce' ),
					'remove'      => __( 'Remove clip', 'gallery-slider-for-woocommerce' ),
					'source'      => __( 'Audio source', 'gallery-slider-for-woocommerce' ),
					'pickAudio'   => __( 'Choose an audio file', 'gallery-slider-for-woocommerce' ),
					'useThis'     => __( 'Use this file', 'gallery-slider-for-woocommerce' ),
					'noAudio'     => __( 'Choose an audio file. A clip without one is not saved.', 'gallery-slider-for-woocommerce' ),
					// The clip's file was deleted from the Media Library (`file_deleted`).
					'fileDeleted' => __( 'Its audio file was deleted from the Media Library. Choose another one, or the clip is not saved.', 'gallery-slider-for-woocommerce' ),
					// A clip with a URL (added in Pro) and no file: it is kept, but doesn't play.
					'urlPro'      => __( 'This clip’s URL plays in Pro only. Choose an audio file to play it on the product page.', 'gallery-slider-for-woocommerce' ),
					// The URL tab is Pro's: its tooltip.
					'locked'      => __( 'Available in Reno Product Gallery Pro.', 'gallery-slider-for-woocommerce' ),
				),
			)
		);
	}
}
