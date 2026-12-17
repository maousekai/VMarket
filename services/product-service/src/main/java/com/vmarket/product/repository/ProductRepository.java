package com.vmarket.product.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Limit;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import com.vmarket.product.model.Product;

public interface ProductRepository extends MongoRepository<Product, String> {
	Optional<Product> findByCreationKey(String creationKey);
	List<Product> findAllBySellerIdAndDeletedAtIsNullOrderByUpdatedAtDesc(String sellerId);
	// Duyệt theo cursor "_id > afterId" (afterId là String hoặc ObjectId, giữ nguyên kiểu BSON):
	// Mongo chỉ so sánh cùng kiểu nên mỗi lượt chỉ trả id cùng kiểu với afterId.
	// Xem CatalogProjectionService.forEachBatch.
	@Query(value = "{ 'shopId': ?0, 'deletedAt': null, '_id': { '$gt': ?1 } }", sort = "{ '_id': 1 }")
	List<Product> findShopBatchAfter(String shopId, Object afterId, Limit limit);
	@Query(value = "{ 'categoryId': ?0, 'deletedAt': null, '_id': { '$gt': ?1 } }", sort = "{ '_id': 1 }")
	List<Product> findCategoryBatchAfter(String categoryId, Object afterId, Limit limit);
	@Query(value = "{ 'deletedAt': null, '_id': { '$gt': ?0 } }", sort = "{ '_id': 1 }")
	List<Product> findBatchAfter(Object afterId, Limit limit);
	List<Product> findAllByDeletedAtIsNullOrderByUpdatedAtDesc();
	boolean existsByCategoryIdAndDeletedAtIsNull(String categoryId);
	boolean existsByBrandIdAndDeletedAtIsNull(String brandId);
	/** Ảnh còn được sản phẩm (chưa xoá) của seller tham chiếu — không được xoá khỏi kho. */
	boolean existsBySellerIdAndImageUrlsAndDeletedAtIsNull(String sellerId, String imageUrl);
}
