package com.vmarket.product;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.vmarket.product.model.Category;
import com.vmarket.product.model.Product;
import com.vmarket.product.model.ProductStatus;
import com.vmarket.product.model.ProductVariant;
import com.vmarket.product.repository.CategoryRepository;
import com.vmarket.product.repository.ProductRepository;
import com.vmarket.product.service.CatalogProjectionBatchWriter;
import com.vmarket.product.service.CatalogProjectionService;
import com.vmarket.product.service.ProductDerivedFields;

@ExtendWith(MockitoExtension.class)
class CatalogProjectionServiceTest {
	@Mock CategoryRepository categoryRepository;
	@Mock ProductRepository productRepository;
	@Mock CatalogProjectionBatchWriter writer;
	private CatalogProjectionService service;

	/** Repository gia: chi lan doc dau tien (mot chuoi rong) tra san pham, cac cursor sau rong. */
	private static List<Product> firstBatch(Object afterId, Product... products) {
		return "".equals(afterId) ? List.of(products) : List.of();
	}

	@BeforeEach
	void setUp() {
		service = new CatalogProjectionService(categoryRepository, productRepository,
				new ProductDerivedFields(), writer);
	}

	@Test
	void categoryProjectionIncludesAncestorsAndEffectiveVisibility() {
		Category root = category("root", null, false);
		Category child = category("child", "root", true);
		when(categoryRepository.findById("child")).thenReturn(Optional.of(child));
		when(categoryRepository.findById("root")).thenReturn(Optional.of(root));

		var projection = service.categoryProjection("child");

		assertThat(projection.path()).containsExactly("child", "root");
		assertThat(projection.visible()).isFalse();
	}

	@Test
	void categoryChangeProjectsDescendantsInBoundedBatches() {
		Category root = category("root", null, false);
		Category child = category("child", "root", true);
		Product product = product("p1", ProductStatus.ACTIVE);
		product.setCategoryId("child");
		when(categoryRepository.findByParentId("root")).thenReturn(List.of(child));
		when(categoryRepository.findByParentId("child")).thenReturn(List.of());
		when(categoryRepository.findById("child")).thenReturn(Optional.of(child));
		when(categoryRepository.findById("root")).thenReturn(Optional.of(root));
		when(productRepository.findCategoryBatchAfter(eq("root"), any(), any())).thenReturn(List.of());
		when(productRepository.findCategoryBatchAfter(eq("child"), any(), any()))
				.thenAnswer(call -> firstBatch(call.getArgument(1), product));

		service.synchronizeCategorySubtree("root");

		assertThat(product.isCategoryVisible()).isFalse();
		assertThat(product.getCategoryPath()).containsExactly("child", "root");
		verify(writer).saveAndPublish(List.of(product));
	}

	@Test
	void shopSuspensionAndModerationRestoreKeepOriginalStatus() {
		Product product = product("p1", ProductStatus.ACTIVE);
		when(productRepository.findShopBatchAfter(eq("shop-1"), any(), any()))
				.thenAnswer(call -> firstBatch(call.getArgument(1), product));

		service.synchronizeShopProducts("shop-1", false);
		product.setModerationRemoved(true);
		product.setStatusBeforeModeration(ProductStatus.ACTIVE);
		product.setModerationRemoved(false);
		product.setStatusBeforeModeration(null);
		service.synchronizeShopProducts("shop-1", true);

		assertThat(product.isShopSuspended()).isFalse();
		assertThat(product.getStatus()).isEqualTo(ProductStatus.ACTIVE);
		assertThat(product.getStatusBeforeShopSuspension()).isNull();
	}

	@Test
	void approvalWhileModeratedPreservesDesiredStatusForLaterAdminRestore() {
		Product product = product("p1", ProductStatus.HIDDEN);
		product.setShopSuspended(true);
		product.setStatusBeforeShopSuspension(ProductStatus.ACTIVE);
		product.setModerationRemoved(true);
		product.setStatusBeforeModeration(ProductStatus.HIDDEN);
		when(productRepository.findShopBatchAfter(eq("shop-1"), any(), any()))
				.thenAnswer(call -> firstBatch(call.getArgument(1), product));

		service.synchronizeShopProducts("shop-1", true);

		assertThat(product.getStatus()).isEqualTo(ProductStatus.HIDDEN);
		assertThat(product.getStatusBeforeModeration()).isEqualTo(ProductStatus.ACTIVE);
	}

	@Test
	void migrationBackfillsDerivedFields() {
		Product product = product("p1", ProductStatus.ACTIVE);
		product.setCategoryId("root");
		product.setMinPrice(null);
		product.setMaxPrice(null);
		product.setAvailableStock(0);
		when(categoryRepository.findById("root")).thenReturn(Optional.of(category("root", null, true)));
		when(productRepository.findBatchAfter(any(), any()))
				.thenAnswer(call -> firstBatch(call.getArgument(0), product));

		service.synchronizeAllProducts();

		assertThat(product.getMinPrice()).isEqualTo(10L);
		assertThat(product.getAvailableStock()).isEqualTo(8);
		verify(writer).saveAndPublish(List.of(product));
	}

	@Test
	void batchesFollowTheLastIdAndCoverLegacyStringAndObjectIdProducts() {
		ObjectId objectId = new ObjectId();
		Product legacy = product("legacy-a", ProductStatus.ACTIVE);
		Product created = product(objectId.toHexString(), ProductStatus.ACTIVE);
		List<Object> cursors = new ArrayList<>();
		when(productRepository.findShopBatchAfter(eq("shop-1"), any(), any())).thenAnswer(call -> {
			Object afterId = call.getArgument(1);
			cursors.add(afterId);
			if ("".equals(afterId)) return List.of(legacy);
			if (new ObjectId(new byte[12]).equals(afterId)) return List.of(created);
			return List.of();
		});

		service.synchronizeShopProducts("shop-1", false);

		// Cursor la id cuoi cua batch truoc, dung kieu BSON (chuoi roi ObjectId), khong dung offset.
		assertThat(cursors).containsExactly("", "legacy-a", new ObjectId(new byte[12]), objectId);
		assertThat(legacy.isShopSuspended()).isTrue();
		assertThat(created.isShopSuspended()).isTrue();
	}

	private Category category(String id, String parentId, boolean active) {
		return new Category(id, id, id, parentId, active, 0, Instant.now(), Instant.now());
	}

	private Product product(String id, ProductStatus status) {
		Product product = new Product();
		product.setId(id);
		product.setShopId("shop-1");
		product.setStatus(status);
		product.setCategoryVisible(true);
		product.setVariants(new ArrayList<>(List.of(new ProductVariant("v1", "SKU", java.util.Map.of(),
				10L, 10, 2, 0))));
		return product;
	}
}
