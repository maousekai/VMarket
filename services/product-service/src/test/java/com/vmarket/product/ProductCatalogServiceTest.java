package com.vmarket.product;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.ArgumentCaptor;
import org.mockito.junit.jupiter.MockitoExtension;

import com.vmarket.product.dto.ProductRequest;
import com.vmarket.product.dto.ProductResponse;
import com.vmarket.events.ProductCreated;
import com.vmarket.product.exception.ApiException;
import com.vmarket.product.event.ProductEventPublisher;
import com.vmarket.product.event.ProductEventFactory;
import com.vmarket.product.model.Category;
import com.vmarket.product.model.Product;
import com.vmarket.product.model.ProductStatus;
import com.vmarket.product.model.ProductUpdateKey;
import com.vmarket.product.model.ProductVariant;
import com.vmarket.product.repository.ProductCatalogQuery;
import com.vmarket.product.repository.ProductRepository;
import com.vmarket.product.repository.ProductUpdateKeyRepository;
import com.vmarket.product.service.BrandService;
import com.vmarket.product.service.CategoryService;
import com.vmarket.product.service.ProductCatalogService;
import com.vmarket.product.service.ProductMapper;
import com.vmarket.product.service.ProductDerivedFields;
import com.vmarket.product.service.ShopAccessService;
import com.vmarket.product.service.CatalogProjectionService;
import tools.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
class ProductCatalogServiceTest {
	@Mock ProductRepository repository;
	@Mock ProductUpdateKeyRepository updateKeys;
	@Mock ProductCatalogQuery query;
	@Mock CategoryService categoryService;
	@Mock BrandService brandService;
	@Mock ProductEventPublisher publisher;
	@Mock ShopAccessService shopAccessService;
	@Mock CatalogProjectionService projections;
	private ProductCatalogService service;

	@BeforeEach
	void setUp() {
		service = new ProductCatalogService(repository, updateKeys, query, categoryService, brandService,
				new ProductMapper(), publisher, new ProductEventFactory(),
				new ProductDerivedFields(), shopAccessService, projections, new ObjectMapper());
	}

	@Test
	void createPersistsSellerAndPublishesCreatedEvent() {
		when(categoryService.getPublicRequired("cat-1")).thenReturn(activeCategory());
		when(repository.save(any(Product.class))).thenAnswer(invocation -> {
			Product product = invocation.getArgument(0);
			product.setId("product-1");
			return product;
		});

		var result = service.create("seller-1", "create-1", request(null, 12));

		assertThat(result.id()).isEqualTo("product-1");
		assertThat(result.availableStock()).isEqualTo(12);
		assertThat(result.variants().get(0).id()).isNotBlank();
		assertThat(result.currency()).isEqualTo("VND");
		assertThat(result.variants().get(0).currency()).isEqualTo("VND");
		verify(shopAccessService).requireActiveOwner("shop-1", "seller-1");
		ArgumentCaptor<ProductCreated> event = ArgumentCaptor.forClass(ProductCreated.class);
		verify(publisher).publishCreated(event.capture());
		assertThat(event.getValue().schemaVersion()).isEqualTo(4);
		assertThat(event.getValue().currency()).isEqualTo("VND");
		assertThat(event.getValue().description()).isEqualTo("Mô tả");
		assertThat(event.getValue().categoryId()).isEqualTo("cat-1");
		assertThat(event.getValue().availableStock()).isEqualTo(12);
		assertThat(event.getValue().variants()).hasSize(1);
	}

	@Test
	void createRetryReturnsOriginalProductAndRejectsChangedBody() {
		when(categoryService.getPublicRequired("cat-1")).thenReturn(activeCategory());
		Product[] stored = new Product[1];
		when(repository.findByCreationKey("seller-1:create-1"))
				.thenAnswer(invocation -> Optional.ofNullable(stored[0]));
		when(repository.save(any(Product.class))).thenAnswer(invocation -> {
			stored[0] = invocation.getArgument(0);
			stored[0].setId("product-1");
			return stored[0];
		});
		assertThat(service.create("seller-1", "create-1", request(null, 12)).id()).isEqualTo("product-1");
		assertThat(service.create("seller-1", "create-1", request(null, 12)).id()).isEqualTo("product-1");
		assertThatThrownBy(() -> service.create("seller-1", "create-1", request(null, 13)))
				.isInstanceOf(ApiException.class).hasMessageContaining("Idempotency-Key");
		verify(repository).save(any(Product.class));
		verify(publisher).publishCreated(any());
	}

	@Test
	void browseRejectsKeywordLongerThanProductNameLimit() {
		assertThatThrownBy(() -> service.browse("a".repeat(201), null, null, null, null, null, "NEWEST", 0, 20))
				.isInstanceOfSatisfying(ApiException.class, error -> {
					assertThat(error.getCode()).isEqualTo("KEYWORD_TOO_LONG");
					assertThat(error.getStatus()).isEqualTo(org.springframework.http.HttpStatus.BAD_REQUEST);
				})
				.hasMessageContaining("tối đa 200");
		verify(query, never()).search(any(), any(), any(), any(), any(), any(), any(),
				org.mockito.ArgumentMatchers.anyInt(), org.mockito.ArgumentMatchers.anyInt());
	}

	@Test
	void updateRejectsAnotherSeller() {
		Product product = product("seller-owner", 0);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));

		assertThatThrownBy(() -> service.update("product-1", "seller-other", "update-1", request("variant-1", 10)))
				.isInstanceOf(ApiException.class)
				.hasMessageContaining("không sở hữu");
		verify(repository, never()).save(any());
	}

	@Test
	void updateCannotReduceStockBelowReservedQuantity() {
		Product product = product("seller-1", 5);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		when(categoryService.getPublicRequired("cat-1")).thenReturn(activeCategory());

		assertThatThrownBy(() -> service.update("product-1", "seller-1", "update-1", request("variant-1", 4)))
				.isInstanceOf(ApiException.class)
				.hasMessageContaining("tạm giữ");
	}

	@Test
	void updateRetryDoesNotRestoreStockChangedAfterFirstResponse() {
		Product product = product("seller-1", 0);
		ProductUpdateKey[] storedKey = new ProductUpdateKey[1];
		when(updateKeys.findByScopedKey("seller-1:update-1"))
				.thenAnswer(invocation -> Optional.ofNullable(storedKey[0]));
		when(updateKeys.save(any())).thenAnswer(invocation -> storedKey[0] = invocation.getArgument(0));
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		when(categoryService.getPublicRequired("cat-1")).thenReturn(activeCategory());
		when(repository.save(product)).thenReturn(product);

		service.update("product-1", "seller-1", "update-1", request("variant-1", 10));
		product.getVariants().get(0).setStock(8);
		ProductResponse replay = service.update("product-1", "seller-1", "update-1", request("variant-1", 10));

		assertThat(replay.variants().get(0).stock()).isEqualTo(8);
		verify(repository, times(1)).save(product);
		verify(publisher, times(1)).publishUpdated(any());
	}

	@Test
	void removingSoldVariantKeepsHiddenSnapshotForReturns() {
		Product product = product("seller-1", 0);
		product.getVariants().get(0).setSoldCount(2);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		when(categoryService.getPublicRequired("cat-1")).thenReturn(activeCategory());
		when(repository.save(product)).thenReturn(product);
		ProductRequest replacement = new ProductRequest("shop-1", "Áo thun", "Mô tả",
				List.of("https://img/1.jpg"), "cat-1", null, ProductStatus.ACTIVE, "VND",
				List.of(new ProductRequest.VariantRequest(null, "SKU-2", new HashMap<>(), 120000L, 5)));

		ProductResponse response = service.update("product-1", "seller-1", "update-2", replacement);

		assertThat(product.getVariants()).anyMatch(variant -> variant.getId().equals("variant-1") && variant.isDeleted());
		assertThat(response.variants()).extracting(ProductResponse.VariantResponse::sku).containsExactly("SKU-2");
	}

	@Test
	void softDeleteHidesProductAndPublishesDeletedEvent() {
		Product product = product("seller-1", 0);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		when(repository.save(product)).thenReturn(product);

		service.delete("product-1", "seller-1");

		assertThat(product.getStatus()).isEqualTo(ProductStatus.HIDDEN);
		assertThat(product.getDeletedAt()).isNotNull();
		verify(publisher).publishDeleted(any());
	}

	@Test
	void sellerCanEditModeratedProductButItRemainsHiddenUntilAdminRestoresIt() {
		Product product = product("seller-1", 0);
		product.setModerationRemoved(true);
		product.setModerationReason("Vi phạm mô tả");
		product.setStatus(ProductStatus.HIDDEN);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		when(categoryService.getPublicRequired("cat-1")).thenReturn(activeCategory());
		when(repository.save(product)).thenReturn(product);

		service.update("product-1", "seller-1", "update-1", request("variant-1", 10));

		assertThat(product.getStatus()).isEqualTo(ProductStatus.HIDDEN);
		assertThat(product.getStatusBeforeModeration()).isEqualTo(ProductStatus.ACTIVE);
	}

	@Test
	void sellerEditWhileShopSuspendedSurvivesApproval() {
		Product product = product("seller-1", 0);
		product.setStatus(ProductStatus.DRAFT);
		product.applyShopSuspension(true);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		when(categoryService.getPublicRequired("cat-1")).thenReturn(activeCategory());
		when(repository.save(product)).thenReturn(product);
		service.update("product-1", "seller-1", "update-1", request("variant-1", 10));
		assertThat(product.getStatus()).isEqualTo(ProductStatus.HIDDEN);
		assertThat(product.getStatusBeforeShopSuspension()).isEqualTo(ProductStatus.ACTIVE);
		product.applyShopSuspension(false);
		assertThat(product.getStatus()).isEqualTo(ProductStatus.ACTIVE);
	}

	@Test
	void restrictionsRestoreDesiredStatusInEitherOrder() {
		for (boolean moderationFirst : List.of(true, false)) {
			Product product = product("seller-1", 0);
			if (moderationFirst) {
				product.applyModerationRestriction(true);
				product.applyShopSuspension(true);
			} else {
				product.applyShopSuspension(true);
				product.applyModerationRestriction(true);
			}
			product.updateDesiredStatus(ProductStatus.DRAFT);
			product.applyShopSuspension(false);
			assertThat(product.getStatus()).isEqualTo(ProductStatus.HIDDEN);
			product.applyModerationRestriction(false);
			assertThat(product.getStatus()).isEqualTo(ProductStatus.DRAFT);
		}
	}

	@Test
	void sellerCanResubmitEditedModeratedProduct() {
		Product product = product("seller-1", 0);
		product.setModerationRemoved(true);
		product.setStatus(ProductStatus.HIDDEN);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		when(repository.save(product)).thenReturn(product);

		service.resubmitModeration("product-1", "seller-1");

		assertThat(product.getModerationResubmittedAt()).isNotNull();
		verify(publisher).publishModerationRequested(any());
	}

	@Test
	void moderationRestoreDoesNotOverwriteStatusSavedBeforeShopSuspension() {
		Product product = product("seller-1", 0);
		product.setShopSuspended(true);
		product.setStatus(ProductStatus.HIDDEN);
		product.setStatusBeforeShopSuspension(ProductStatus.ACTIVE);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		when(repository.save(product)).thenReturn(product);

		service.moderate("product-1", true, "Vi phạm");
		service.moderate("product-1", false, null);

		assertThat(product.getStatusBeforeShopSuspension()).isEqualTo(ProductStatus.ACTIVE);
		assertThat(product.getStatus()).isEqualTo(ProductStatus.HIDDEN);
	}

	@Test
	void clearingModerationTwiceKeepsActiveProductListed() {
		Product product = product("seller-1", 0);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		service.moderate("product-1", false, null);
		assertThat(product.getStatus()).isEqualTo(ProductStatus.ACTIVE);
		verify(repository, never()).save(any());
	}

	@Test
	void repeatedModerationRemovalDoesNotPublishAgain() {
		Product product = product("seller-1", 0);
		product.setModerationRemoved(true);
		product.setModerationReason("Vi phạm");
		product.setStatus(ProductStatus.HIDDEN);
		when(repository.findById("product-1")).thenReturn(Optional.of(product));
		service.moderate("product-1", true, "Vi phạm");
		verify(repository, never()).save(any());
		verify(publisher, never()).publishModerated(any());
	}

	private ProductRequest request(String variantId, long stock) {
		return new ProductRequest("shop-1", "Áo thun", "Mô tả", List.of("https://img/1.jpg"),
				"cat-1", null, ProductStatus.ACTIVE, "VND",
				List.of(new ProductRequest.VariantRequest(variantId, "SKU-1", new HashMap<>(java.util.Map.of("size", "M")),
						100000L, stock)));
	}

	private Category activeCategory() {
		return new Category("cat-1", "Thời trang", "thoi-trang", null, true, 0, Instant.now(), Instant.now());
	}

	private Product product(String sellerId, long reserved) {
		Product product = new Product();
		product.setId("product-1");
		product.setSellerId(sellerId);
		product.setShopId("shop-1");
		product.setName("Áo thun");
		product.setDescription("Mô tả");
		product.setImageUrls(List.of("https://img/1.jpg"));
		product.setCategoryId("cat-1");
		product.setStatus(ProductStatus.ACTIVE);
		product.setVariants(List.of(new ProductVariant("variant-1", "SKU-1", new HashMap<>(),
				100000L, 10, reserved, 0)));
		product.setCreatedAt(Instant.now());
		product.setUpdatedAt(Instant.now());
		return product;
	}
}
