package com.vmarket.product.service;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.BiFunction;
import java.util.function.Consumer;

import org.bson.types.ObjectId;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;

import com.vmarket.product.model.Category;
import com.vmarket.product.model.Product;
import com.vmarket.product.repository.CategoryRepository;
import com.vmarket.product.repository.ProductRepository;

/** Maintains materialized category/shop/derived projections in bounded read batches. */
@Service
public class CatalogProjectionService {
	private static final Limit BATCH = Limit.of(100);
	/**
	 * Mốc đầu của từng kiểu _id, theo thứ tự sắp xếp của Mongo (chuỗi trước ObjectId). Mongo không so
	 * sánh khác kiểu nên duyệt id chuỗi cũ trước rồi tới ObjectId.
	 */
	private static final List<Object> FIRST_IDS = List.of("", new ObjectId(new byte[12]));

	/**
	 * Duyệt theo cursor "_id > id cuối của batch trước" thay vì offset: sản phẩm bị xoá hay đổi giữa
	 * hai batch không làm lệch trang nên không bỏ sót sản phẩm phía sau.
	 */
	static void forEachBatch(BiFunction<Object, Limit, List<Product>> query, Consumer<List<Product>> handle) {
		for (Object first : FIRST_IDS) {
			Object afterId = first;
			while (true) {
				List<Product> batch = query.apply(afterId, BATCH);
				if (batch.isEmpty()) break;
				handle.accept(batch);
				String last = batch.get(batch.size() - 1).getId();
				afterId = first instanceof ObjectId ? new ObjectId(last) : last;
			}
		}
	}

	private final CategoryRepository categoryRepository;
	private final ProductRepository productRepository;
	private final ProductDerivedFields derivedFields;
	private final CatalogProjectionBatchWriter batchWriter;

	public CatalogProjectionService(CategoryRepository categoryRepository, ProductRepository productRepository,
			ProductDerivedFields derivedFields, CatalogProjectionBatchWriter batchWriter) {
		this.categoryRepository = categoryRepository;
		this.productRepository = productRepository;
		this.derivedFields = derivedFields;
		this.batchWriter = batchWriter;
	}

	public CategoryProjection categoryProjection(String categoryId) {
		List<String> path = new ArrayList<>();
		Set<String> visited = new HashSet<>();
		String cursor = categoryId;
		boolean visible = true;
		while (cursor != null && visited.add(cursor)) {
			Category category = categoryRepository.findById(cursor).orElse(null);
			if (category == null) {
				visible = false;
				break;
			}
			path.add(category.getId());
			visible &= category.isActive();
			cursor = category.getParentId();
		}
		if (cursor != null) visible = false;
		return new CategoryProjection(List.copyOf(path), visible);
	}

	public void applyCategory(Product product) {
		CategoryProjection projection = categoryProjection(product.getCategoryId());
		product.setCategoryPath(projection.path());
		product.setCategoryVisible(projection.visible());
	}

	public void synchronizeCategorySubtree(String rootCategoryId) {
		Set<String> visited = new HashSet<>();
		ArrayDeque<String> categories = new ArrayDeque<>();
		categories.add(rootCategoryId);
		while (!categories.isEmpty()) {
			String categoryId = categories.removeFirst();
			if (!visited.add(categoryId)) continue;
			synchronizeCategoryProducts(categoryId);
			categoryRepository.findByParentId(categoryId)
					.forEach(child -> categories.addLast(child.getId()));
		}
	}

	public void synchronizeShopProducts(String shopId, boolean active) {
		forEachBatch((afterId, limit) -> productRepository.findShopBatchAfter(shopId, afterId, limit), batch -> {
			List<Product> changed = new ArrayList<>();
			for (Product product : batch) {
				if (applyShopState(product, active)) changed.add(product);
			}
			batchWriter.saveAndPublish(changed);
		});
	}

	public void synchronizeAllProducts() {
		forEachBatch(productRepository::findBatchAfter, batch -> {
			Map<String, CategoryProjection> categories = new HashMap<>();
			List<Product> changed = new ArrayList<>();
			for (Product product : batch) {
				Long oldMin = product.getMinPrice();
				Long oldMax = product.getMaxPrice();
				long oldStock = product.getAvailableStock();
				boolean categoryChanged = refreshCategory(product, categories);
				derivedFields.refresh(product);
				if (categoryChanged || !Objects.equals(oldMin, product.getMinPrice())
						|| !Objects.equals(oldMax, product.getMaxPrice()) || oldStock != product.getAvailableStock()) {
					product.setUpdatedAt(Instant.now());
					changed.add(product);
				}
			}
			batchWriter.saveAndPublish(changed);
		});
	}

	private boolean refreshCategory(Product product, Map<String, CategoryProjection> categories) {
		List<String> oldPath = product.getCategoryPath() == null ? List.of() : product.getCategoryPath();
		boolean oldVisible = product.isCategoryVisible();
		CategoryProjection projection = categories.computeIfAbsent(product.getCategoryId(), this::categoryProjection);
		product.setCategoryPath(projection.path());
		product.setCategoryVisible(projection.visible());
		boolean changed = !oldPath.equals(product.getCategoryPath()) || oldVisible != product.isCategoryVisible();
		if (changed) product.setUpdatedAt(Instant.now());
		return changed;
	}

	private boolean applyShopState(Product product, boolean active) {
		if (!product.applyShopSuspension(!active)) return false;
		product.setUpdatedAt(Instant.now());
		return true;
	}

	private void synchronizeCategoryProducts(String categoryId) {
		forEachBatch((afterId, limit) -> productRepository.findCategoryBatchAfter(categoryId, afterId, limit),
				batch -> {
					Map<String, CategoryProjection> categories = new HashMap<>();
					List<Product> changed = new ArrayList<>();
					for (Product product : batch) {
						if (refreshCategory(product, categories)) changed.add(product);
					}
					batchWriter.saveAndPublish(changed);
				});
	}

	public record CategoryProjection(List<String> path, boolean visible) {
	}
}
